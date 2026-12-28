"use client";

export function SliceChrome({
  theme,
  rtl,
  onTheme,
  onRtl,
}: {
  theme: "light" | "dark";
  rtl: boolean;
  onTheme: () => void;
  onRtl: () => void;
}) {
  return (
    <div className="slice-chrome">
      <button type="button" data-theme-toggle onClick={onTheme}>
        {theme === "dark" ? "Light" : "Dark"}
      </button>
      <button type="button" data-rtl-toggle onClick={onRtl}>
        {rtl ? "LTR" : "RTL"}
      </button>
    </div>
  );
}
