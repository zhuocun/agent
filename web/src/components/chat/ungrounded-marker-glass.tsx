"use client";

import "./answer-glass.css";

// Honesty marker for an ungrounded web-search turn. Same copy as the current
// marker; the prototype draws it as a quiet footnote under the answer.
export function UngroundedMarkerGlass() {
  return (
    <div className="g-ungrounded" data-testid="ungrounded-marker">
      Answered without live sources.
    </div>
  );
}
