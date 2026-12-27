"use client";

export function ActivityGlass({
  label,
  size = 20,
  hidden = false,
}: {
  label: string;
  size?: number;
  hidden?: boolean;
}) {
  return (
    <span
      className="g-activity"
      role={hidden ? undefined : "status"}
      aria-hidden={hidden ? true : undefined}
    >
      <svg
        className="spin"
        width={size}
        height={size}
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
      <span>{label}</span>
    </span>
  );
}
