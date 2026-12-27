import { notFound } from "next/navigation";

import { GlassGallery } from "./gallery";

// Review surface for the flagged foundation. Absent from production.
export default function GlassGalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <GlassGallery />;
}
