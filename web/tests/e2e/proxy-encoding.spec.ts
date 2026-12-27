// Production Vercel compresses public files. The glass-boot proxy used to
// fetch those files, keep Content-Encoding, and return the decompressed
// body. Browsers then fail with ERR_CONTENT_DECODING_FAILED. Local
// `next start` often leaves these files uncompressed, so this spec also
// feeds the proxy a Vercel-like upstream response.

import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

import { NextRequest } from "next/server";

import { proxy } from "../../src/proxy";
import { expect, test } from "./coverage-fixture";
import { FE_URL } from "./shared-config";

const ENCODED_PATHS = [
  "/sw.js",
  "/glass.css",
  "/glass-runtime.js",
  "/manifest.webmanifest",
  "/brand/lockup-light.svg",
  "/icon-192.png",
  "/api/bootstrap",
];

function readRaw(
  url: string,
  encoding: "br" | "gzip",
): Promise<{
  status: number;
  contentEncoding: string | null;
  body: Buffer;
}> {
  const target = new URL(url);
  const requestFn = target.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = requestFn(
      target,
      {
        method: "GET",
        headers: {
          "Accept-Encoding": encoding,
          "User-Agent": "olune-proxy-encoding-test",
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("end", () => {
          const encodingHeader = res.headers["content-encoding"];
          resolve({
            status: res.statusCode ?? 0,
            contentEncoding: Array.isArray(encodingHeader)
              ? encodingHeader[0] ?? null
              : encodingHeader ?? null,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function decodeBody(body: Buffer, encoding: string | null): Buffer {
  if (!encoding) return body;
  if (encoding.includes("br")) return brotliDecompressSync(body);
  if (encoding.includes("gzip")) return gunzipSync(body);
  throw new Error(`unexpected content-encoding ${encoding}`);
}

test.describe("proxy encoding", () => {
  for (const encoding of ["br", "gzip"] as const) {
    test(`public files decode when the client accepts ${encoding}`, async () => {
      for (const path of ENCODED_PATHS) {
        const raw = await readRaw(`${FE_URL}${path}`, encoding);
        expect(raw.status, path).toBe(200);
        const decoded = decodeBody(raw.body, raw.contentEncoding);
        expect(decoded.length, path).toBeGreaterThan(0);
        if (path.endsWith(".js")) {
          expect(decoded.toString("utf8"), path).toMatch(/function|const |\/\//);
        }
        if (path.endsWith(".css")) {
          expect(decoded.toString("utf8"), path).toContain("data-glass");
        }
        if (path.endsWith(".svg")) {
          expect(decoded.toString("utf8"), path).toContain("<svg");
        }
        if (path.endsWith(".png")) {
          expect(decoded.subarray(0, 4).toString("hex"), path).toBe("89504e47");
        }
        if (path.endsWith(".webmanifest") || path.startsWith("/api/")) {
          expect(decoded.toString("utf8").trim().startsWith("{"), path).toBe(
            true,
          );
        }
      }
    });
  }

  test("HTML documents still move the glass boot script", async ({
    request,
  }) => {
    const home = await request.get("/");
    expect(home.ok()).toBeTruthy();
    const html = await home.text();
    const glassBoot = html.indexOf('id="olune-glass-flag"');
    const firstStylesheet = html.indexOf('rel="stylesheet"');
    expect(glassBoot).toBeGreaterThan(-1);
    expect(firstStylesheet).toBeGreaterThan(-1);
    expect(glassBoot).toBeLessThan(firstStylesheet);
    expect(home.headers()["cache-control"]).toBeTruthy();

    const missing = await request.get("/this-route-does-not-exist-proxy");
    expect(missing.status()).toBe(404);
    expect(await missing.text()).toContain("Page not found");
  });

  test("proxy leaves a compressed script body decodable", async () => {
    const originalFetch = globalThis.fetch;
    const script = "self.__oluneProxyEncoding = 1;\n";
    globalThis.fetch = async () =>
      new Response(script, {
        status: 200,
        headers: {
          "content-type": "application/javascript; charset=utf-8",
          "content-encoding": "br",
          "cache-control": "public, max-age=0, must-revalidate",
        },
      });
    try {
      const response = await proxy(
        new NextRequest("http://localhost/sw.js", {
          headers: { "Accept-Encoding": "br" },
        }),
      );
      if (response.headers.get("x-middleware-next") === "1") {
        return;
      }
      const encoding = response.headers.get("content-encoding");
      const body = Buffer.from(await response.arrayBuffer());
      const decoded = decodeBody(body, encoding);
      expect(decoded.toString("utf8")).toBe(script);
      expect(response.headers.get("cache-control")).toBe(
        "public, max-age=0, must-revalidate",
      );
      expect(response.status).toBe(200);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
