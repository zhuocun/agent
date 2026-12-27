import type { Metadata } from "next";

import { PlatformStatusSeam } from "@/components/status/platform-status-seam";
import { GLASSBELL_RELEASED, PRODUCT_NAME, pageTitleFor } from "@/lib/brand";

// Public platform-status route: `/status`. A server-component shell that owns
// metadata; the live `/api/status` fetch + rendering happen client-side in
// PlatformStatusView via the same apiClient (FE `/api/*` rewrite) the rest of
// the app uses, so we don't resolve the BE origin server-side. The page is
// public and unauthenticated — anyone can check platform health — and we keep
// it out of search indexes since it's an operational surface, not content.

export const metadata: Metadata = {
  title: pageTitleFor(GLASSBELL_RELEASED, "Platform status"),
  description: `Live operational status for ${PRODUCT_NAME}.`,
  robots: { index: false, follow: false },
};

export default function StatusPage() {
  return <PlatformStatusSeam />;
}
