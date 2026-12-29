"""Models and efforts a person picks by id, beside the older capability tiers.

Stored values
-------------
The columns that held a tier id (`preferences.default_tier_id`,
`conversation.selected_tier_id`, `project.default_tier_id`) now hold either a
tier id or a model id. The two DeepSeek models are written as the tier that
already means them (V4 Pro as `smart`, V4.1 Flash as `auto`), so a backend
rolled back to the tier-only code still reads them. Only a Claude or OpenAI
model is written as its own id.

Effort is written to `default_reasoning_effort_id` in the older ids where one
exists (`low` as `minimal`, `high` as `standard`, `max` as `extended`), for the
same reason. Only `off` has no older id.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from datetime import datetime
from typing import cast

from fastapi import status

from app.config import Settings
from app.errors import AppError, ErrorAction, ErrorEnvelope
from app.providers.deepseek_schedule import (
    deepseek_rate_multiplier,
    is_deepseek_peak,
    next_price_change,
)
from app.providers.tiers import (
    _ANTHROPIC_LABEL_FOR,
    _ANTHROPIC_MODEL_FOR,
    TIER_BINDINGS,
    PickedTurn,
    TierBinding,
    _openai_model_for,
    get_binding,
    get_provider_route,
    is_known_tier,
    web_search_available_for_binding,
)
from app.schemas.common import EffortId, ModelTierId, ReasoningEffortId
from app.schemas.tier import ModelOption

FLASH_MODEL_ID = "deepseek-flash"
V4_PRO_MODEL_ID = "deepseek-v4-pro"
DEFAULT_EFFORT: EffortId = "high"

# How a stored tier id reads: (model, effort until the person has chosen one).
_TIER_CHOICES: dict[str, tuple[str, EffortId]] = {
    "auto": (FLASH_MODEL_ID, "high"),
    "fast": (FLASH_MODEL_ID, "off"),
    "smart": (V4_PRO_MODEL_ID, "high"),
    "pro": (FLASH_MODEL_ID, "max"),
}
_TIER_FOR_MODEL: dict[str, ModelTierId] = {
    FLASH_MODEL_ID: "auto",
    V4_PRO_MODEL_ID: "smart",
}


def model_of(stored: str) -> str:
    """The model a stored tier or model id stands for."""
    choice = _TIER_CHOICES.get(stored)
    return choice[0] if choice is not None else stored


def held_effort(stored: str) -> EffortId | None:
    """The effort a stored tier implies; None for a stored model id."""
    choice = _TIER_CHOICES.get(stored)
    return choice[1] if choice is not None else None


def implied_effort(stored: str, *, chosen: bool) -> EffortId | None:
    """`heldEffort` on the wire: a tier's effort, until the person has chosen."""
    return None if chosen else held_effort(stored)


def legacy_tier(stored: str) -> ModelTierId:
    """The tier id older clients are given for a stored value.

    A Claude or OpenAI model reads as `auto`, the tier that never needs the Pro
    plan and never calls V4 Pro on the platform key.
    """
    if stored in _TIER_CHOICES:
        return cast(ModelTierId, stored)
    return _TIER_FOR_MODEL.get(stored, "auto")


def store_model(model_id: str, current: str | None) -> str:
    """What to write when `model_id` is chosen over the stored value `current`.

    Choosing the model already held keeps the stored value, so a `fast` or `pro`
    chat keeps its effort until the person chooses one.
    """
    if current is not None and model_of(current) == model_id:
        return current
    return _TIER_FOR_MODEL.get(model_id, model_id)


def read_effort(stored: str) -> EffortId | None:
    """The person's chosen effort, or None when they have not chosen."""
    if stored == "off":
        return "off"
    if stored == "minimal":
        return "low"
    if stored == "standard":
        return "high"
    if stored == "extended":
        return "max"
    return None


def legacy_effort(stored: str) -> ReasoningEffortId:
    """The reasoning-effort id older clients are given for a stored value."""
    if stored in ("minimal", "standard", "extended"):
        return cast(ReasoningEffortId, stored)
    return "minimal" if stored == "off" else "auto"


def store_effort(effort: EffortId) -> str:
    stored: dict[EffortId, str] = {
        "off": "off",
        "low": "minimal",
        "high": "standard",
        "max": "extended",
    }
    return stored[effort]


@dataclass(frozen=True)
class PickableModel:
    id: str
    provider_id: str
    # The tier whose binding on this provider carries the model's price and
    # capabilities.
    source_tier: ModelTierId
    name: str
    short_name: str


_DEEPSEEK_MODELS = (
    PickableModel(FLASH_MODEL_ID, "deepseek", "fast", "DeepSeek V4.1 Flash", "V4.1 Flash"),
    PickableModel(V4_PRO_MODEL_ID, "deepseek", "smart", "DeepSeek V4 Pro", "V4 Pro"),
)


def catalog(settings: Settings) -> list[PickableModel]:
    models = list(_DEEPSEEK_MODELS)
    claude_tiers: tuple[ModelTierId, ...] = ("fast", "smart", "pro")
    for tier_id in claude_tiers:
        label = _ANTHROPIC_LABEL_FOR[tier_id]
        models.append(
            PickableModel(
                _ANTHROPIC_MODEL_FOR[tier_id],
                "anthropic",
                tier_id,
                label,
                label.removeprefix("Claude "),
            )
        )
    seen = {model.id for model in models}
    openai_tiers: tuple[ModelTierId, ...] = ("fast", "smart", "auto", "pro")
    for tier_id in openai_tiers:
        model_id = _openai_model_for(tier_id, settings)
        if model_id and model_id not in seen and not is_known_tier(model_id):
            seen.add(model_id)
            models.append(PickableModel(model_id, "openai", tier_id, model_id, model_id))
    return models


def find_model(model_id: str, settings: Settings) -> PickableModel | None:
    return next((model for model in catalog(settings) if model.id == model_id), None)


def requires_account(model: PickableModel) -> bool:
    """Everything but V4.1 Flash needs a signed-in account. None needs a plan."""
    return model.id != FLASH_MODEL_ID


def requires_own_key(model: PickableModel) -> bool:
    return model.provider_id != "deepseek"


# Which OpenAI models take `reasoning_effort`, by OpenAI's documentation. Low is
# sent as `medium`, High as `high`, and Instant as `none` where the model has it.
# A model matched by neither rule is sent no effort parameter at all, because
# models such as gpt-4o reject a request that carries one.
#
# Cannot stop reasoning (no Instant):
#   o-series, gpt-5: "All models before gpt-5.1 default to medium reasoning
#     effort, and do not support none." (the `reasoning_effort` docstring in
#     github.com/openai/openai-python, types/chat/completion_create_params.py)
#   gpt-6-astra, gpt-6.1-sol, gpt-6.2-astra, gpt-6.2-sol: they reject `none`;
#     gpt-6.3-astra: low, medium, high, xhigh.
#     (developers.openai.com/api/docs/guides/reasoning)
# Can answer without reasoning (`none`), each on
# developers.openai.com/api/docs/models/<id>:
#   gpt-5.1, gpt-5.2, gpt-5.4, gpt-5.4-mini, gpt-5.4-nano, gpt-5.5,
#   gpt-5.6-sol (alias gpt-5.6), gpt-5.6-terra, gpt-5.6-luna, gpt-6-sol,
#   gpt-6-luna, gpt-6.1-terra
_DATE = r"(-\d{4}-\d{2}-\d{2})?"
_OPENAI_ALWAYS_REASONS = re.compile(
    r"(o1|o3|o3-mini|o4-mini|gpt-5(-mini|-nano)?"
    r"|gpt-6-astra|gpt-6\.1-sol|gpt-6\.2-astra|gpt-6\.2-sol|gpt-6\.3-astra)" + _DATE
)
_OPENAI_CAN_SKIP_REASONING = re.compile(
    r"(gpt-5\.(1|2|5)|gpt-5\.4(-mini|-nano)?|gpt-5\.6(-sol|-terra|-luna)?"
    r"|gpt-6-sol|gpt-6-luna|gpt-6\.1-terra)" + _DATE
)


def model_efforts(model: PickableModel) -> list[EffortId]:
    """The efforts a model really takes; empty when it has no effort setting."""
    if model.provider_id == "deepseek":
        return ["off", "low", "high", "max"]
    if model.provider_id == "openai":
        if _OPENAI_CAN_SKIP_REASONING.fullmatch(model.id):
            return ["off", "low", "high"]
        if _OPENAI_ALWAYS_REASONS.fullmatch(model.id):
            return ["low", "high"]
    return []


def applied_effort(model: PickableModel, effort: EffortId) -> EffortId | None:
    """The effort `model` runs at when `effort` is asked for.

    Instant runs as Low on a model that cannot stop reasoning, and Max runs as
    High where the model stops there.
    """
    efforts = model_efforts(model)
    if not efforts:
        return None
    if effort in efforts:
        return effort
    return "low" if effort == "off" else "high"


# From GPT-5.4 on, Chat Completions refuses function tools unless
# `reasoning_effort` is `none`: "Starting with GPT-5.4, Chat Completions does not
# support tool calling with `reasoning_effort` values other than `none`."
# (developers.openai.com/api/docs/guides/migrate-to-responses). A picked model
# keeps its effort and is offered no tools, web search included.
_OPENAI_GPT_VERSION = re.compile(r"gpt-(\d+)(?:\.(\d+))?(?:-|$)")


def _openai_refuses_tools(model: PickableModel) -> bool:
    if model.provider_id != "openai":
        return False
    version = _OPENAI_GPT_VERSION.match(model.id)
    if version is None:
        return False
    return (int(version[1]), int(version[2] or 0)) >= (5, 4)


def route_provider_id(model: PickableModel, settings: Settings) -> str:
    """The backend that serves the model: the fake one in dev and tests."""
    return "fake" if settings.provider_backend == "fake" else model.provider_id


def model_binding(
    model: PickableModel,
    settings: Settings,
    *,
    effort: EffortId = DEFAULT_EFFORT,
    requested: PickableModel | None = None,
) -> TierBinding:
    """The binding that runs `model` at `effort`.

    Its tier is only the label older clients read on the answer. Flash is `fast`
    at every effort, which also keeps it outside the guest premium allotment.
    """
    base = get_binding(
        model.source_tier,
        settings=settings,
        provider_id=(
            None
            if model.provider_id == "deepseek" and settings.provider_backend == "fake"
            else model.provider_id
        ),
    )
    assert base is not None
    tier_id: ModelTierId = "fast" if model.id == FLASH_MODEL_ID else "smart"
    return _pick(
        replace(base, tier=next(b.tier for b in TIER_BINDINGS if b.tier.id == tier_id)),
        model,
        effort=effort,
        requested=requested or model,
    )


def _pick(
    base: TierBinding,
    model: PickableModel,
    *,
    effort: EffortId,
    requested: PickableModel,
) -> TierBinding:
    applied = applied_effort(model, effort)

    thinking: bool | None = None
    reasoning_effort: str | None = None
    if applied is not None and model.provider_id == "deepseek":
        thinking = applied != "off"
        reasoning_effort = applied if thinking else None
    elif applied is not None:
        reasoning_effort = {"off": "none", "low": "medium"}.get(applied, "high")

    tools = not _openai_refuses_tools(model)
    return replace(
        base,
        supports_tools=tools,
        supports_web_search=base.supports_web_search and tools,
        model_id=model.id,
        model_label=model.name,
        thinking=thinking,
        reasoning_effort=reasoning_effort,
        picked=_picked_turn(model.id, applied, effort, requested),
    )


def _picked_turn(
    model_id: str,
    applied: EffortId | None,
    asked: EffortId,
    requested: PickableModel,
) -> PickedTurn:
    if requested.id == model_id:
        return PickedTurn(effort=applied, asked_effort=asked)
    return PickedTurn(
        effort=applied,
        asked_effort=asked,
        requested_model_id=requested.id,
        requested_model_label=requested.name,
        requested_effort=applied_effort(requested, asked),
    )


def fallback_binding_for(
    candidate: TierBinding, chosen: TierBinding, settings: Settings
) -> TierBinding | None:
    """`candidate`, a tier's binding on another provider, standing in for `chosen`.

    It keeps the candidate's tier, so guest limits count it as they count a tier
    request's fallback, and runs at the effort the person asked for as far as
    its model takes one.
    """
    assert chosen.picked is not None
    requested = find_model(
        chosen.picked.requested_model_id or chosen.model_id, settings
    )
    assert requested is not None
    asked = chosen.picked.asked_effort
    if candidate.provider_id == "fake":
        # The dev and test route has no model of its own to look up.
        return replace(
            candidate,
            picked=_picked_turn(
                candidate.model_id, chosen.picked.effort, asked, requested
            ),
        )
    model = find_model(candidate.model_id, settings)
    if model is None:
        return None
    return _pick(
        candidate,
        model,
        effort=asked,
        requested=requested,
    )


def internal_effort(binding: TierBinding) -> tuple[str | None, bool | None]:
    """`(reasoning_effort, thinking)` for planner and worker calls.

    DeepSeek research calls stay at `high`, or off when the person chose
    Instant or Low, so a Max answer does not raise what those calls cost.
    """
    if binding.picked is None or binding.provider_id != "deepseek":
        return None, None
    if binding.picked.effort in ("off", "low"):
        return None, False
    return "high", True


def model_options(
    settings: Settings,
    *,
    usable_provider_ids: set[str],
    own_key_provider_ids: set[str],
    now: datetime,
) -> list[ModelOption]:
    """The bootstrap model list, priced at `now`."""
    options: list[ModelOption] = []
    for model in catalog(settings):
        binding = model_binding(model, settings)
        route = get_provider_route(model.provider_id)
        assert route is not None
        deepseek = model.provider_id == "deepseek"
        multiplier = deepseek_rate_multiplier(now) if deepseek else 1.0
        change = next_price_change(now) if deepseek else None
        cache_read = binding.cache_read_per_m
        options.append(
            ModelOption(
                id=model.id,
                provider_id=model.provider_id,
                provider_label=route.label,
                name=model.name,
                short_name=model.short_name,
                requires_account=requires_account(model),
                requires_own_key=requires_own_key(model),
                available=(
                    model.provider_id in own_key_provider_ids
                    if requires_own_key(model)
                    else route_provider_id(model, settings) in usable_provider_ids
                ),
                efforts=model_efforts(model),
                supports_web_search=web_search_available_for_binding(binding, settings),
                supports_attachments=binding.supports_attachments,
                supports_vision=binding.supports_vision,
                price_in_per_m=binding.list_price_in_per_m * multiplier,
                price_out_per_m=binding.list_price_out_per_m * multiplier,
                cache_read_per_m=None if cache_read is None else cache_read * multiplier,
                is_peak_price=deepseek and is_deepseek_peak(now),
                price_changes_at=None if change is None else change.isoformat(),
                data_policy=route.data_policy,
            )
        )
    return options


# --- Errors ------------------------------------------------------------------
# A request that names a model is refused if the person may not use it. When the
# model itself fails, another provider may answer, as for a tier request.


def _short_name(model_id: str, settings: Settings) -> str:
    model = find_model(model_id, settings)
    return model.short_name if model is not None else model_id


def _meta(model_id: str) -> dict[str, str]:
    return {"modelId": model_id, "fallbackModelId": FLASH_MODEL_ID}


def invalid_model(model_id: str) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="INVALID_MODEL",
            severity="error",
            title="Invalid input",
            body=f"Unknown model id {model_id!r}.",
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def sign_in_required(model: PickableModel) -> AppError:
    return AppError(
        ErrorEnvelope(
            code="SIGN_IN_REQUIRED",
            severity="warning",
            title=f"Sign in to use {model.short_name}",
            body=(
                "Guests can use V4.1 Flash. Any account can use V4 Pro, and your "
                "message is saved here."
                if model.id == V4_PRO_MODEL_ID
                else "Guests can use V4.1 Flash. Sign in and add your own key to "
                f"use {model.short_name}."
            ),
            actions=[ErrorAction(label="Sign Up or Sign In", kind="open_settings")],
            meta=_meta(model.id),
        ),
        status.HTTP_403_FORBIDDEN,
    )


def key_required(model: PickableModel) -> AppError:
    route = get_provider_route(model.provider_id)
    label = route.label if route is not None else model.provider_id
    return AppError(
        ErrorEnvelope(
            code="MODEL_KEY_REQUIRED",
            severity="error",
            title=f"{model.short_name} needs your {label} key",
            body=f"Add your {label} key, or choose another model.",
            actions=[ErrorAction(label="Add Key", kind="open_settings")],
            meta=_meta(model.id),
        ),
        status.HTTP_400_BAD_REQUEST,
    )


def unavailable_envelope(
    model_id: str,
    settings: Settings,
    *,
    saved: bool,
    tried: TierBinding | None = None,
    text_appeared: bool = False,
    retry_after_ms: int | None = None,
) -> ErrorEnvelope:
    """`saved` says the person's message was stored before the model failed.

    `tried` is the model that stood in and failed too. `meta` always names it;
    the text does not say it couldn't answer once it had started to.
    """
    sentences: list[str] = []
    meta = {"modelId": model_id}
    if tried is not None:
        found = find_model(tried.model_id, settings)
        meta["triedModelId"] = tried.model_id
        meta["triedModelLabel"] = tried.model_label
        if not text_appeared:
            name = found.short_name if found is not None else tried.model_label
            sentences.append(f"{name} couldn't answer either.")
    if saved:
        sentences.append("Your message is saved.")
    return ErrorEnvelope(
        code="MODEL_UNAVAILABLE",
        severity="error",
        title=f"{_short_name(model_id, settings)} isn't available right now",
        body=" ".join(sentences),
        actions=[ErrorAction(label="Try Again", kind="retry")],
        retry_after_ms=retry_after_ms,
        meta=meta,
    )
