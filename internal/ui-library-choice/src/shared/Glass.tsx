import type { CSSProperties, ReactNode } from "react";

export function Glass({
  className = "",
  thick,
  style,
  children,
  id,
}: {
  className?: string;
  thick?: boolean;
  style?: CSSProperties;
  children?: ReactNode;
  id?: string;
}) {
  return (
    <div id={id} className={`lg ${thick ? "thick" : ""} ${className}`} style={style}>
      <span className="fx" aria-hidden="true">
        <i className="s" />
        <i className="a" />
        <i className="e" />
        <i className="n" />
        <i className="r" />
      </span>
      {children}
    </div>
  );
}
