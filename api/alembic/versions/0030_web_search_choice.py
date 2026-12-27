"""Store Web Search as unset, on, or off.

Revision ID: 0030_web_search_choice
Revises: 0029_platform_budget_reservation
Create Date: 2026-12-27 00:00:00.000000

Adds nullable `web_search_choice` beside the existing boolean
`web_search_default`:

- NULL = unset
- true = on
- false = off

Existing true rows become on. Existing false rows become unset. The boolean
column stays NOT NULL so the previous app version can keep reading and
writing it during the deploy window. Triggers copy a boolean change into
the new column, and leave an unchanged false echo as unset.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0030_web_search_choice"
down_revision: str | Sequence[str] | None = "0029_platform_budget_reservation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("preferences") as batch_op:
        batch_op.add_column(sa.Column("web_search_choice", sa.Boolean(), nullable=True))
    op.execute(
        sa.text(
            "UPDATE preferences SET web_search_choice = TRUE "
            "WHERE web_search_default = TRUE"
        )
    )
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.execute(
            sa.text(
                """
                CREATE TRIGGER preferences_web_search_choice_insert
                AFTER INSERT ON preferences
                FOR EACH ROW
                WHEN NEW.web_search_choice IS NULL AND NEW.web_search_default = 1
                BEGIN
                    UPDATE preferences
                    SET web_search_choice = 1
                    WHERE user_id = NEW.user_id;
                END
                """
            )
        )
        op.execute(
            sa.text(
                """
                CREATE TRIGGER preferences_web_search_choice_update
                AFTER UPDATE OF web_search_default ON preferences
                FOR EACH ROW
                WHEN NEW.web_search_default IS NOT OLD.web_search_default
                BEGIN
                    UPDATE preferences
                    SET web_search_choice = NEW.web_search_default
                    WHERE user_id = NEW.user_id;
                END
                """
            )
        )
        return
    op.execute(
        sa.text(
            """
            CREATE OR REPLACE FUNCTION preferences_web_search_choice_sync()
            RETURNS trigger AS $$
            BEGIN
                IF TG_OP = 'INSERT' THEN
                    IF NEW.web_search_choice IS NULL AND NEW.web_search_default THEN
                        NEW.web_search_choice := TRUE;
                    END IF;
                    RETURN NEW;
                END IF;
                IF NEW.web_search_default IS DISTINCT FROM OLD.web_search_default THEN
                    NEW.web_search_choice := NEW.web_search_default;
                END IF;
                RETURN NEW;
            END;
            $$ LANGUAGE plpgsql
            """
        )
    )
    op.execute(
        sa.text(
            """
            CREATE TRIGGER preferences_web_search_choice_insert
            BEFORE INSERT ON preferences
            FOR EACH ROW
            EXECUTE FUNCTION preferences_web_search_choice_sync()
            """
        )
    )
    op.execute(
        sa.text(
            """
            CREATE TRIGGER preferences_web_search_choice_update
            BEFORE UPDATE OF web_search_default ON preferences
            FOR EACH ROW
            EXECUTE FUNCTION preferences_web_search_choice_sync()
            """
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.execute(sa.text("DROP TRIGGER IF EXISTS preferences_web_search_choice_update"))
        op.execute(sa.text("DROP TRIGGER IF EXISTS preferences_web_search_choice_insert"))
    else:
        op.execute(
            sa.text(
                "DROP TRIGGER IF EXISTS preferences_web_search_choice_update ON preferences"
            )
        )
        op.execute(
            sa.text(
                "DROP TRIGGER IF EXISTS preferences_web_search_choice_insert ON preferences"
            )
        )
        op.execute(sa.text("DROP FUNCTION IF EXISTS preferences_web_search_choice_sync()"))
    with op.batch_alter_table("preferences") as batch_op:
        batch_op.drop_column("web_search_choice")
