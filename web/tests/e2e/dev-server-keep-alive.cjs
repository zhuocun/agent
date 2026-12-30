// Preloaded into the `next dev` server that Playwright starts. Node closes an
// idle connection after 5 s, and `next dev` has no option for that. A worker
// that is busy at that moment can send `route.fetch` on the closed connection
// and get "socket hang up". uvicorn gets the same 65 s in playwright.config.ts.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const http = require("node:http");

const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  this.keepAliveTimeout = 65_000;
  return listen.apply(this, args);
};
