"""DeepSeek tier by effort mapping, and the unchanged mapping for other providers."""

from __future__ import annotations

import pytest

from app.config import Settings
from app.providers.tiers import get_binding
from app.routes.conversations import (
    _map_internal_reasoning_effort,
    _map_reasoning_effort,
)

# (tier, effort) -> (reasoning_effort_override, thinking_override)
_DEEPSEEK_TABLE: dict[tuple[str, str | None], tuple[str | None, bool | None]] = {
    ("fast", None): (None, None),
    ("fast", "auto"): (None, None),
    ("fast", "minimal"): (None, False),
    ("fast", "standard"): ("high", True),
    ("fast", "extended"): ("max", True),
    ("smart", None): ("high", None),
    ("smart", "auto"): ("high", None),
    ("smart", "minimal"): ("low", True),
    ("smart", "standard"): ("high", True),
    ("smart", "extended"): ("max", True),
    ("pro", None): ("max", None),
    ("pro", "auto"): ("max", None),
    ("pro", "minimal"): ("low", True),
    ("pro", "standard"): ("high", True),
    ("pro", "extended"): ("max", True),
}


@pytest.mark.parametrize(("tier_id", "effort"), list(_DEEPSEEK_TABLE))
def test_deepseek_tier_effort_table(tier_id: str, effort: str | None) -> None:
    binding = get_binding(tier_id)  # type: ignore[arg-type]
    assert binding is not None
    assert binding.provider_id == "deepseek"
    assert _map_reasoning_effort(effort, binding) == _DEEPSEEK_TABLE[(tier_id, effort)]  # type: ignore[arg-type]


def test_openai_mapping_is_unchanged() -> None:
    settings = Settings(provider_backend="openai", openai_api_key="x")
    smart = get_binding("smart", settings=settings)
    pro = get_binding("pro", settings=settings)
    assert smart is not None and pro is not None
    assert smart.provider_id == "openai"
    assert _map_reasoning_effort(None, smart) == (None, None)
    assert _map_reasoning_effort("auto", smart) == (None, None)
    assert _map_reasoning_effort("minimal", smart) == (None, False)
    assert _map_reasoning_effort("standard", smart) == ("medium", None)
    assert _map_reasoning_effort("extended", smart) == ("high", None)
    assert _map_reasoning_effort("auto", pro) == (pro.reasoning_effort, None)


def test_internal_deepseek_calls_do_not_inherit_pro_max() -> None:
    pro = get_binding("pro")
    smart = get_binding("smart")
    fast = get_binding("fast")
    assert pro is not None and smart is not None and fast is not None
    assert _map_internal_reasoning_effort("auto", pro) == ("high", True)
    assert _map_internal_reasoning_effort("extended", pro) == ("high", True)
    assert _map_internal_reasoning_effort("standard", smart) == ("high", True)
    assert _map_internal_reasoning_effort("minimal", smart) == (None, False)
    assert _map_internal_reasoning_effort("auto", fast) == (None, False)
    assert _map_internal_reasoning_effort("extended", fast) == (None, False)
