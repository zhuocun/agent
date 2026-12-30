import type { CSSProperties } from "react";

export const OPERATIONAL_TITLE = "All Systems Operational";
export const OPERATIONAL_BODY =
  "Recent requests are completing normally. There are no known platform issues right now.";
export const STATUS_ROW_LABELS = {
  window: "Time Window",
  requests: "Recent Requests",
  errors: "Errors",
};

// Typical values, so each unseen row wraps as the loaded one does.
const UNSEEN_ROWS = [
  [STATUS_ROW_LABELS.window, "Last 15 minutes"],
  [STATUS_ROW_LABELS.requests, "0"],
  [STATUS_ROW_LABELS.errors, "0"],
];

// The glass Status page's grey bars for its heading and card. The loaded text is
// laid out unseen and the bars are drawn over it, so they take its size in any
// font, width or text size. Styled in public/glass.css.
export function StatusWaitBars({ heroClassName }: { heroClassName: string }) {
  return (
    // One element, so the column's gap does not push the card down.
    <div>
      <div className={`${heroClassName} status-wait-hero`}>
        <span className="sk" style={{ width: 24, height: 24 }} />
        <WaitText
          className="t-t1"
          text={OPERATIONAL_TITLE}
          lines={["100%", "100%"]}
          lastLine="100%"
          style={{ "--line": "var(--st-l)", "--bar": "28px" }}
        />
        <WaitText
          className="t-bd"
          text={OPERATIONAL_BODY}
          // Enough for the narrowest screen at the largest text size.
          lines={[
            ...["100%", "92%", "96%", "90%", "94%", "92%"],
            ...["100%", "90%", "96%", "92%", "94%"],
          ]}
          lastLine="60%"
          style={{ "--line": "var(--bd-l)", "--bar": "16px", maxWidth: 380 }}
        />
      </div>
      <div className="status-wait-card">
        <div className="g-card fp-status-card">
          {UNSEEN_ROWS.map(([label, value]) => (
            <div key={label} className="g-row">
              <span className="fp-row-label">{label}</span>
              <span className="fp-row-value">{value}</span>
            </div>
          ))}
        </div>
        <span className="sk" />
      </div>
    </div>
  );
}

function WaitText({
  className,
  text,
  lines,
  lastLine,
  style,
}: {
  className: string;
  text: string;
  // Bar widths from the top; as many show as the text has lines above its last.
  lines: string[];
  lastLine: string;
  style: CSSProperties & Record<"--line" | "--bar", string>;
}) {
  return (
    <div className="status-wait-text" style={style}>
      <div className={className}>{text}</div>
      <div className="status-wait-lines">
        {lines.map((width, index) => (
          <span key={index} className="sk" style={{ width }} />
        ))}
      </div>
      <span className="sk status-wait-last" style={{ width: lastLine }} />
    </div>
  );
}
