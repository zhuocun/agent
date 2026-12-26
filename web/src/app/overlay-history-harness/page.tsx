import { notFound } from "next/navigation";

import { OverlayHistoryHarness } from "./harness";

// Test-only surface. No current product flow closes two overlays and opens
// another in one turn, so the queue-order regression is driven here.
export default function OverlayHistoryHarnessPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <OverlayHistoryHarness />;
}
