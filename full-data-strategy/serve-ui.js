const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const UI_DIR = path.join(ROOT, "ui");
const DATA_FILE = path.join(ROOT, "data", "gold2500-10pct-backtest.json");
const STRATEGY_FILE = path.join(ROOT, "data", "strategy-ui.json");
const PORT = Number(process.env.PORT || 4177);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function send(res, status, body, type) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      send(res, 404, "Not found", "text/plain; charset=utf-8");
      return;
    }
    send(res, 200, data, TYPES[path.extname(filePath)] || "application/octet-stream");
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/api/backtest") {
    serveFile(res, DATA_FILE);
    return;
  }
  if (url.pathname === "/api/strategies") {
    serveFile(res, STRATEGY_FILE);
    return;
  }
  const rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(UI_DIR, rel));
  if (!filePath.startsWith(UI_DIR)) {
    send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return;
  }
  serveFile(res, filePath);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Open http://127.0.0.1:${PORT}`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Gold 2500 bank UI: http://127.0.0.1:${PORT}`);
});
