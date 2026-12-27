import type { Metadata } from "next";

import { NotFoundSeam } from "@/components/status/not-found-seam";
import { GLASSBELL_RELEASED, pageTitleFor } from "@/lib/brand";

export const metadata: Metadata = {
  title: pageTitleFor(GLASSBELL_RELEASED, "Page not found"),
  description: "The page you are looking for does not exist.",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return <NotFoundSeam />;
}
