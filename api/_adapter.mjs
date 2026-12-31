export function adapt(handler) {
  return async function vercelHandler(req, res) {
    try {
      const url = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers || {})) {
        if (Array.isArray(value)) headers.set(key, value.join(", "));
        else if (value !== undefined) headers.set(key, String(value));
      }
      let body;
      if (!["GET", "HEAD"].includes(req.method || "GET")) {
        const incoming = req.body;
        body = typeof incoming === "string" ? incoming : incoming === undefined ? "" : JSON.stringify(incoming);
        headers.delete("content-length");
      }
      const request = new Request(url, { method: req.method || "GET", headers, body });
      const response = await handler(request);
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(await response.text());
    } catch {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ error: "The request could not be completed." }));
    }
  };
}
