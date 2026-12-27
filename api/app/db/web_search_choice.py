"""Map the stored Web Search choice to the old boolean and back.

`web_search_choice` is NULL for unset, true for on, and false for off.
`web_search_default` stays the old-client boolean: true only when the choice
is on. A boolean write is an explicit choice only when that boolean changes.
An unchanged false echo leaves unset in place.
"""

from __future__ import annotations

from typing import assert_never

from app.schemas.preferences import WebSearchChoice


def choice_from_row(
    choice: bool | None,
    boolean_default: bool,
) -> WebSearchChoice:
    if choice is True:
        return "on"
    if choice is False:
        return "off"
    if boolean_default:
        return "on"
    return "unset"


def columns_for_choice(choice: WebSearchChoice) -> tuple[bool, bool | None]:
    match choice:
        case "on":
            return True, True
        case "off":
            return False, False
        case "unset":
            return False, None
        case _:
            assert_never(choice)


def resolve_choice(
    *,
    existing_choice: WebSearchChoice,
    existing_boolean: bool,
    incoming_choice: WebSearchChoice | None,
    incoming_boolean: bool | None,
) -> WebSearchChoice:
    if incoming_choice is not None:
        # A remembered on or off is an explicit choice. A stale client that
        # still holds "unset" must not erase it. Only Settings, or an explicit
        # on/off write, changes a remembered choice.
        if incoming_choice == "unset" and existing_choice in ("on", "off"):
            return existing_choice
        return incoming_choice
    if incoming_boolean is None:
        return existing_choice
    if incoming_boolean:
        return "on"
    if existing_boolean:
        return "off"
    return existing_choice
