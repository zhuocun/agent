"use client";

import { useEffect, useRef, useState } from "react";

const ANSWER =
  "A two-height sheet keeps the conversation visible. Nested pages slide inside the same sheet. The menu grows out of its button. A long press lifts the row. The composer stays one glass control while the answer streams.";

export function StreamPane() {
  const [stream, setStream] = useState("");
  const renders = useRef(0);
  renders.current += 1;

  useEffect(() => {
    const w = window as unknown as {
      __slice?: Record<string, unknown>;
    };
    w.__slice = {
      ...(w.__slice ?? {}),
      streamRenders: () => renders.current,
      startStream: () => {
        setStream("");
        let i = 0;
        const id = window.setInterval(() => {
          i += 2;
          setStream(ANSWER.slice(0, i));
          if (i >= ANSWER.length) window.clearInterval(id);
        }, 16);
      },
    };
  }, []);

  return (
    <div className="turn a" data-stream>
      {stream || "Ask anything."}
    </div>
  );
}
