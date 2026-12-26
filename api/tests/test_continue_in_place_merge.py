"""Pure merge of a Continue stream onto a stopped answer."""

from app.messages.continue_in_place import merge_continue_parts


def test_merge_continue_parts_joins_text_and_unions_sources() -> None:
    merged = merge_continue_parts(
        [
            {"type": "reasoning", "text": "A"},
            {"type": "text", "text": "Hello"},
            {
                "type": "sources",
                "items": [{"id": 1, "title": "One", "url": "https://example.com/1"}],
                "requested": True,
            },
        ],
        [
            {"type": "reasoning", "text": "B"},
            {"type": "text", "text": " world"},
            {
                "type": "sources",
                "items": [
                    {"id": 1, "title": "One", "url": "https://example.com/1"},
                    {"id": 2, "title": "Two", "url": "https://example.com/2"},
                ],
                "requested": True,
            },
        ],
    )
    assert merged[0] == {"type": "reasoning", "text": "AB"}
    assert {"type": "text", "text": "Hello world"} in merged
    sources = next(part for part in merged if part["type"] == "sources")
    assert [item["url"] for item in sources["items"]] == [
        "https://example.com/1",
        "https://example.com/2",
    ]
