"""Whether a caller may choose a model, shared by every path that takes one."""

from __future__ import annotations

from app.config import Settings
from app.db.models import User
from app.providers.models import (
    PickableModel,
    find_model,
    invalid_model,
    model_of,
    requires_account,
    sign_in_required,
)


def check_model(model_id: str, user: User, settings: Settings) -> PickableModel:
    """Return the model, refusing an unknown one and a guest without access."""
    model = find_model(model_id, settings)
    if model is None:
        raise invalid_model(model_id)
    if user.is_anonymous and requires_account(model):
        raise sign_in_required(model)
    return model


def check_choosable(
    model_id: str, user: User, settings: Settings, *, current: str | None = None
) -> None:
    """Check a model about to be stored as a chat, default or project model.

    A signed-in caller may save back a model that is no longer configured, so an
    unrelated settings change is not refused. Guests are checked every time.
    """
    if not user.is_anonymous and current is not None and model_of(current) == model_id:
        return
    check_model(model_id, user, settings)
