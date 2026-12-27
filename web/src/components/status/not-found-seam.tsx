"use client";

import { GlassSeam } from "@/lib/glass-seam";
import { NotFoundView } from "@/components/status/not-found-view";

export function NotFoundSeam() {
  return <GlassSeam surface="not-found" Current={NotFoundView} props={{}} />;
}
