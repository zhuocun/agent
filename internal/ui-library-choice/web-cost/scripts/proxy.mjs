import http from "node:http";

const FE = process.env.FE ?? "http://127.0.0.1:3460";
const BE = process.env.BE ?? "http://127.0.0.1:8000";
const PORT = Number(process.env.PORT ?? 3461);

function targetFor(url) {
  return url.startsWith("/api/") ? BE : FE;
}

const server = http.createServer(async (req, res) => {
  const dest = targetFor(req.url ?? "/");
  const url = dest + (req.url ?? "/");
  const headers = { ...req.headers, host: new URL(dest).host, "accept-encoding": "identity" };
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      redirect: "manual",
    });
    res.statusCode = upstream.status;
    const cookies = upstream.headers.getSetCookie?.() ?? [];
    upstream.headers.forEach((value, key) => {
      if (key === "transfer-encoding" || key === "set-cookie" || key === "content-encoding" || key === "content-length") return;
      res.setHeader(key, value);
    });
    if (cookies.length) res.setHeader("set-cookie", cookies);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.statusCode = 502;
    res.end(String(err));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`proxy ${PORT} -> fe ${FE} be ${BE}`);
});
