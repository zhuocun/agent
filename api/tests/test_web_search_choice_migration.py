"""Upgrade and downgrade `0030_web_search_choice` on SQLite and Postgres.

The migration adds a nullable choice column, maps existing true rows to on,
and leaves existing false rows unset. Old code can still read and write the
boolean column. Downgrade drops the new column and keeps the boolean.
"""

from __future__ import annotations

import os
import tempfile
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Engine

from alembic import command

_API_ROOT = Path(__file__).resolve().parent.parent
_POSTGRES_URL = os.environ.get(
    "WEB_SEARCH_MIGRATE_POSTGRES_URL",
    "postgresql+asyncpg://olune:olune@127.0.0.1:5432/olune_migrate",
)
_LOCK_ROW_COUNT = 2000


def _alembic_config() -> Config:
    cfg = Config(str(_API_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(_API_ROOT / "alembic"))
    return cfg


def _run_alembic(async_url: str, action: str, revision: str) -> None:
    from app.config import get_settings

    prior = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = async_url
    get_settings.cache_clear()
    error: list[BaseException] = []

    def _worker() -> None:
        try:
            cfg = _alembic_config()
            if action == "upgrade":
                command.upgrade(cfg, revision)
            else:
                command.downgrade(cfg, revision)
        except BaseException as exc:
            error.append(exc)

    worker = threading.Thread(target=_worker)
    worker.start()
    worker.join()
    if prior is None:
        os.environ.pop("DATABASE_URL", None)
    else:
        os.environ["DATABASE_URL"] = prior
    get_settings.cache_clear()
    if error:
        raise error[0]


def _sync_url(async_url: str) -> str:
    if async_url.startswith("sqlite+aiosqlite:"):
        return "sqlite:" + async_url.removeprefix("sqlite+aiosqlite:")
    if async_url.startswith("postgresql+asyncpg:"):
        return "postgresql+psycopg:" + async_url.removeprefix("postgresql+asyncpg:")
    raise AssertionError(f"unsupported url: {async_url}")


def _reset_postgres(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))


def _insert_user_and_prefs(engine: Engine, *, search_on: bool) -> str:
    user_id = str(uuid4())
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, name, is_anonymous, plan_label) "
                "VALUES (:id, NULL, 'Guest', TRUE, 'Free')"
            ),
            {"id": user_id},
        )
        conn.execute(
            text(
                "INSERT INTO preferences (user_id, web_search_default) "
                "VALUES (:id, :search_on)"
            ),
            {"id": user_id, "search_on": search_on},
        )
    return user_id


def _choice(engine: Engine, user_id: str) -> tuple[object, object]:
    with engine.connect() as conn:
        row = conn.execute(
            text(
                "SELECT web_search_default, web_search_choice "
                "FROM preferences WHERE user_id = :id"
            ),
            {"id": user_id},
        ).one()
    return row[0], row[1]


def _boolean_only(engine: Engine, user_id: str) -> object:
    with engine.connect() as conn:
        return conn.execute(
            text("SELECT web_search_default FROM preferences WHERE user_id = :id"),
            {"id": user_id},
        ).scalar_one()


def _exercise_upgrade_and_downgrade(async_url: str, sync_url: str) -> dict[str, float]:
    engine = create_engine(sync_url)
    try:
        if engine.dialect.name == "postgresql":
            _reset_postgres(engine)
        _run_alembic(async_url, "upgrade", "0029_platform_budget_reservation")
        off_id = _insert_user_and_prefs(engine, search_on=False)
        on_id = _insert_user_and_prefs(engine, search_on=True)
        extra_ids = [
            _insert_user_and_prefs(engine, search_on=index % 2 == 0)
            for index in range(_LOCK_ROW_COUNT)
        ]

        stall = {"max_seconds": 0.0, "stop": False}

        def _probe() -> None:
            probe = create_engine(sync_url)
            try:
                while not stall["stop"]:
                    started_read = time.perf_counter()
                    try:
                        with probe.connect() as conn:
                            conn.execute(text("SELECT count(*) FROM preferences"))
                    except Exception:
                        pass
                    waited = time.perf_counter() - started_read
                    if waited > stall["max_seconds"]:
                        stall["max_seconds"] = waited
            finally:
                probe.dispose()

        probe_thread = threading.Thread(target=_probe)
        probe_thread.start()
        started = time.perf_counter()
        try:
            _run_alembic(async_url, "upgrade", "0030_web_search_choice")
        finally:
            stall["stop"] = True
            probe_thread.join()
        upgrade_seconds = time.perf_counter() - started
        lock_seconds = float(stall["max_seconds"])

        columns = {column["name"] for column in inspect(engine).get_columns("preferences")}
        assert "web_search_choice" in columns
        assert "web_search_default" in columns

        off_boolean, off_choice = _choice(engine, off_id)
        on_boolean, on_choice = _choice(engine, on_id)
        assert bool(off_boolean) is False
        assert off_choice is None
        assert bool(on_boolean) is True
        assert bool(on_choice) is True

        # Old code reads and writes only the boolean column.
        assert bool(_boolean_only(engine, off_id)) is False
        with engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE preferences SET json_mode_default = TRUE "
                    "WHERE user_id = :id"
                ),
                {"id": off_id},
            )
        _, still_unset = _choice(engine, off_id)
        assert still_unset is None

        with engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE preferences SET web_search_default = TRUE "
                    "WHERE user_id = :id"
                ),
                {"id": off_id},
            )
        _, turned_on = _choice(engine, off_id)
        assert bool(turned_on) is True

        with engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE preferences SET web_search_default = FALSE "
                    "WHERE user_id = :id"
                ),
                {"id": off_id},
            )
        _, turned_off = _choice(engine, off_id)
        assert turned_off is not None
        assert bool(turned_off) is False

        with engine.begin() as conn:
            conn.execute(
                text(
                    "UPDATE preferences SET web_search_default = FALSE "
                    "WHERE user_id = :id"
                ),
                {"id": extra_ids[1]},
            )
        _, echoed = _choice(engine, extra_ids[1])
        assert echoed is None

        started = time.perf_counter()
        _run_alembic(async_url, "downgrade", "0029_platform_budget_reservation")
        downgrade_seconds = time.perf_counter() - started

        columns = {column["name"] for column in inspect(engine).get_columns("preferences")}
        assert "web_search_choice" not in columns
        assert bool(_boolean_only(engine, on_id)) is True
        assert bool(_boolean_only(engine, off_id)) is False
        return {
            "upgrade_seconds": upgrade_seconds,
            "downgrade_seconds": downgrade_seconds,
            "lock_seconds": lock_seconds,
        }
    finally:
        engine.dispose()


@pytest.fixture
def sqlite_migrate_urls() -> Iterator[tuple[str, str]]:
    fd, path = tempfile.mkstemp(prefix="web-search-migrate-", suffix=".sqlite3")
    os.close(fd)
    sqlite_path = Path(path)
    try:
        yield f"sqlite+aiosqlite:///{sqlite_path}", f"sqlite:///{sqlite_path}"
    finally:
        sqlite_path.unlink(missing_ok=True)


def test_sqlite_upgrade_and_downgrade_with_existing_rows(
    sqlite_migrate_urls: tuple[str, str],
) -> None:
    async_url, sync_url = sqlite_migrate_urls
    timings = _exercise_upgrade_and_downgrade(async_url, sync_url)
    print(
        "sqlite web_search_choice migration "
        f"upgrade={timings['upgrade_seconds']:.3f}s "
        f"downgrade={timings['downgrade_seconds']:.3f}s "
        f"lock={timings['lock_seconds']:.3f}s "
        f"rows={_LOCK_ROW_COUNT + 2}"
    )


def _postgres_available() -> bool:
    try:
        engine = create_engine(_sync_url(_POSTGRES_URL))
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        engine.dispose()
        return True
    except Exception:
        return False


@pytest.mark.skipif(not _postgres_available(), reason="Postgres is not reachable")
def test_postgres_upgrade_and_downgrade_with_existing_rows() -> None:
    async_url = _POSTGRES_URL
    sync_url = _sync_url(async_url)
    timings = _exercise_upgrade_and_downgrade(async_url, sync_url)
    print(
        "postgres web_search_choice migration "
        f"upgrade={timings['upgrade_seconds']:.3f}s "
        f"downgrade={timings['downgrade_seconds']:.3f}s "
        f"lock={timings['lock_seconds']:.3f}s "
        f"rows={_LOCK_ROW_COUNT + 2}"
    )
