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

export async function proxy(request: NextRequest) {
  if (!shouldRewrite(request)) return NextResponse.next();

  const headers = new Headers(request.headers);
  headers.set(SKIP_HEADER, "1");
  const upstream = await fetch(request.url, {
    headers,
    redirect: "manual",
  });
  const contentType = upstream.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") || !upstream.body) {
    return new NextResponse(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  }

  const html = await upstream.text();
  const moved = moveGlassBootFirst(html);
  const outHeaders = new Headers(upstream.headers);
  outHeaders.delete("content-encoding");
  outHeaders.delete("content-length");
  outHeaders.delete("transfer-encoding");
  outHeaders.delete("set-cookie");
  const response = new NextResponse(moved, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
  for (const cookie of upstream.headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|favicon.ico).*)"],
};
