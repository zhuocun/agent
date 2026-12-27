import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { moveGlassBootFirst } from "@/lib/move-glass-boot";

const SKIP_HEADER = "x-olune-glass-boot-placed";

function shouldRewrite(request: NextRequest): boolean {
  if (request.headers.get(SKIP_HEADER) === "1") return false;
  if (request.method !== "GET") return false;
  if (request.headers.get("rsc") === "1") return false;
  if (request.headers.get("next-router-prefetch") === "1") return false;
  return true;
}

function isHtmlDocumentPath(pathname: string): boolean {
  const last = pathname.split("/").pop() ?? "";
  return !last.includes(".");
}

function rebuiltResponse(
  upstream: Response,
  body: BodyInit | null,
): NextResponse {
  const headers = new Headers(upstream.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  headers.delete("set-cookie");
  const response = new NextResponse(body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
  for (const cookie of upstream.headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  if (!shouldRewrite(request)) return NextResponse.next();
  // Public files keep their original bytes and Content-Encoding. Fetching
  // them here would decompress the body and leave the encoding header.
  if (!isHtmlDocumentPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const headers = new Headers(request.headers);
  headers.set(SKIP_HEADER, "1");
  const upstream = await fetch(request.url, {
    headers,
    redirect: "manual",
  });
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") || !upstream.body) {
    return rebuiltResponse(upstream, upstream.body);
  }

  const html = await upstream.text();
  return rebuiltResponse(upstream, moveGlassBootFirst(html));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|.*\\.[^/]+$).*)"],
};
