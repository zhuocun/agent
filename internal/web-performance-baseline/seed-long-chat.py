#!/usr/bin/env python3
"""Insert a 200-message chat with code fences and tables into the local SQLite DB."""

from __future__ import annotations

import json
import sqlite3
import sys
import uuid
from datetime import datetime, timedelta, timezone

ASSISTANT = """Here is a short result with a table and a code sample.

| Step | Cost | Notes |
| --- | --- | --- |
| Parse | 12 ms | markdown |
| Layout | 31 ms | tables wrap |
| Paint | 18 ms | code block |

```python
def cost(rows):
    total = 0
    for row in rows:
        total += row["ms"]
    return total
```

The table stays in the reading column and the fence stays selectable.
"""


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: seed-long-chat.py SQLITE CONVERSATION_ID TITLE")
    db_path, conversation_id, title = sys.argv[1], sys.argv[2], sys.argv[3]
    con = sqlite3.connect(db_path)
    con.execute("PRAGMA foreign_keys = ON")
    row = con.execute(
        "SELECT id FROM conversation WHERE id = ?", (conversation_id,)
    ).fetchone()
    if row is None:
        raise SystemExit(f"conversation {conversation_id} not found")
    con.execute("DELETE FROM message WHERE conversation_id = ?", (conversation_id,))
    start = datetime.now(timezone.utc) - timedelta(minutes=200)
    user_id = None
    for i in range(100):
        created_user = (start + timedelta(seconds=i * 2)).strftime("%Y-%m-%d %H:%M:%S.%f")
        created_asst = (start + timedelta(seconds=i * 2 + 1)).strftime(
            "%Y-%m-%d %H:%M:%S.%f"
        )
        user_msg = str(uuid.uuid4())
        asst_msg = str(uuid.uuid4())
        user_id = user_msg
        con.execute(
            """
            INSERT INTO message (
              id, conversation_id, client_message_id, role, parts, parts_version,
              status, created_at
            ) VALUES (?, ?, ?, 'user', ?, 0, NULL, ?)
            """,
            (
                user_msg,
                conversation_id,
                str(uuid.uuid4()),
                json.dumps([{"type": "text", "text": f"Question {i + 1}: show the table and code."}]),
                created_user,
            ),
        )
        con.execute(
            """
            INSERT INTO message (
              id, conversation_id, role, parts, parts_version, status,
              responds_to_message_id, created_at
            ) VALUES (?, ?, 'assistant', ?, 0, 'done', ?, ?)
            """,
            (
                asst_msg,
                conversation_id,
                json.dumps(
                    [
                        {"type": "reasoning", "text": "Looked up the sample.", "durationSec": 0.2},
                        {"type": "text", "text": ASSISTANT},
                    ]
                ),
                user_msg,
                created_asst,
            ),
        )
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")
    con.execute(
        "UPDATE conversation SET title = ?, updated_at = ? WHERE id = ?",
        (title, now, conversation_id),
    )
    con.commit()
    count = con.execute(
        "SELECT COUNT(*) FROM message WHERE conversation_id = ?", (conversation_id,)
    ).fetchone()[0]
    print(json.dumps({"conversationId": conversation_id, "messages": count, "lastUser": user_id}))


if __name__ == "__main__":
    main()
