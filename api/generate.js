// Vercel Node serverless function (CommonJS)
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed." });
  }
  const key = process.env.POLLINATIONS_API_KEY;
  if (!key) {
    return res.status(500).json({ ok: false, error: "Server is missing its API key." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const text = String((body && body.text) || "").trim().slice(0, 700);
  if (!text) {
    return res.status(400).json({ ok: false, error: "Please enter a prompt." });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55000);
  try {
    const url =
      "https://gen.pollinations.ai/image/" + encodeURIComponent(text) +
      "?model=flux&width=1024&height=1024&nologo=true&key=" + encodeURIComponent(key);
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { Authorization: "Bearer " + key }
    });

    if (!r.ok) {
      const map = {
        429: "Too many requests. Please wait a minute and try again.",
        401: "Invalid API key. Please check the server settings.",
        403: "Invalid API key. Please check the server settings.",
        402: "Out of credits. Please top up your Pollinations account."
      };
      const status = r.status === 429 ? 429 : r.status === 402 ? 402 : r.status === 401 || r.status === 403 ? 401 : 502;
      return res.status(status).json({
        ok: false,
        error: map[r.status] || "The image service had a problem. Please try again."
      });
    }

    const type = r.headers.get("content-type") || "";
    if (!type.startsWith("image/")) {
      return res.status(502).json({ ok: false, error: "The image service returned an unexpected reply." });
    }
    const buf = Buffer.from(await r.arrayBuffer());
    return res.status(200).json({
      ok: true,
      prompt: text,
      url: "data:" + type + ";base64," + buf.toString("base64")
    });
  } catch (e) {
    const timedOut = e && e.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      ok: false,
      error: timedOut ? "The image took too long. Please try again." : "Could not reach the image service."
    });
  } finally {
    clearTimeout(timer);
  }
};
