const http = require("http");
const fs = require("fs");
const path = require("path");

const port = Number(process.env.PORT) || 3000;
const root = __dirname;
const dist = path.join(root, "dist");
const staticRoot = fs.existsSync(dist) ? dist : root;
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};
const codeFiles = [
  "index.html",
  ".gitignore",
  ".env.example",
  "package-lock.json",
  "src/App.jsx",
  "src/main.jsx",
  "src/supabase.js",
  "legacy.html",
  "styles.css",
  "app.js",
  "server.js",
  "package.json",
  "vite.config.mjs",
  "supabase/migrations/20261224000000_initial_schema.sql",
  "supabase/migrations/20261225000000_password_recovery.sql",
  "supabase/migrations/20261226000000_admin_profiles.sql",
  "supabase/migrations/20261227000000_remove_password_hash.sql"
];

function sendJson(response, statusCode, value) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function isLocalRequest(request) {
  const address = request.socket.remoteAddress;
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

async function handleCodeApi(request, response, pathname) {
  if (!isLocalRequest(request)) {
    sendJson(response, 403, { error: "Code tools are available only from the local server." });
    return true;
  }

  if (request.method === "GET" && pathname === "/api/export") {
    try {
      const files = {};
      for (const fileName of codeFiles) {
        files[fileName] = await fs.promises.readFile(path.join(root, fileName), "utf8");
      }
      sendJson(response, 200, {
        format: "himaya-code-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        files
      });
    } catch (error) {
      sendJson(response, 500, { error: "Unable to export code files." });
    }
    return true;
  }

  if (request.method === "POST" && pathname === "/api/import") {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", chunk => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) {
        request.destroy();
      }
    });
    request.on("end", async () => {
      try {
        const backup = JSON.parse(body);
        const supportedFormat = backup.format === "himaya-code-backup" && backup.version === 1
          || backup.format === "himaya-all-files-records" && backup.version === 2;
        if (!supportedFormat || !backup.files) {
          sendJson(response, 400, { error: "Invalid Himaya code backup." });
          return;
        }
        const missing = codeFiles.filter(fileName => typeof backup.files[fileName] !== "string");
        if (missing.length) {
          sendJson(response, 400, { error: `Missing code files: ${missing.join(", ")}` });
          return;
        }
        const extra = Object.keys(backup.files).filter(fileName => !codeFiles.includes(fileName));
        if (extra.length) {
          sendJson(response, 400, { error: `Unsupported code files: ${extra.join(", ")}` });
          return;
        }

        const originals = {};
        for (const fileName of codeFiles) {
          originals[fileName] = await fs.promises.readFile(path.join(root, fileName), "utf8");
        }
        try {
          for (const fileName of codeFiles) {
            await fs.promises.writeFile(path.join(root, fileName), backup.files[fileName], "utf8");
          }
        } catch (error) {
          for (const fileName of codeFiles) {
            await fs.promises.writeFile(path.join(root, fileName), originals[fileName], "utf8");
          }
          throw error;
        }
        sendJson(response, 200, {
          message: "All files and records imported. Reload the browser; restart the server if server.js changed."
        });
      } catch (error) {
        if (!response.headersSent) {
          sendJson(response, 400, { error: "Unable to import code backup." });
        }
      }
    });
    return true;
  }

  return false;
}

const server = http.createServer((request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  let pathname = decodeURIComponent(requestUrl.pathname);
  if (pathname.startsWith("/api/")) {
    handleCodeApi(request, response, pathname).then(handled => {
      if (!handled) {
        sendJson(response, 404, { error: "API endpoint not found." });
      }
    });
    return;
  }
  if (pathname === "/") pathname = "/index.html";

  const filePath = path.resolve(staticRoot, `.${pathname}`);
  if (!filePath.startsWith(`${staticRoot}${path.sep}`) && filePath !== staticRoot) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    fs.createReadStream(filePath).pipe(response);
  });
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Himaya website running at http://localhost:${port}`);
});
