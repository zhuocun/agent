"use client";

import type { ComponentType } from "react";

import "./answer-glass.css";

export function UngroundedMarkerGlass({
  current: _Current,
}: {
  current: ComponentType;
}) {
  void _Current;
  return (
    <>
      <span hidden data-glass-mount="ungrounded-marker-glass" />
      <div className="g-ungrounded" data-testid="ungrounded-marker">
        Answered without live sources.
      </div>
    </>
  );
}
