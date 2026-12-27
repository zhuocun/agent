"use client";

import "./message-list-glass.css";

export function TypingIndicatorGlass() {
  return (
    <div
      aria-hidden="true"
      data-testid="typing-indicator"
      className="g-think t-sh"
    >
      <svg
        className="g-think-spin"
        width={20}
        height={20}
        viewBox="0 0 20 20"
        aria-hidden="true"
      >
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <path
            key={index}
            d="M10 1.8v4"
            transform={`rotate(${index * 45} 10 10)`}
            opacity={(0.25 + (0.75 * index) / 7).toFixed(2)}
          />
        ))}
      </svg>
      <span>Thinking…</span>
    </div>
  );
}
