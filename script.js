/* EDIT: backend endpoint (the only place it appears) */
const API_ENDPOINT = "/api/generate";
const TIMEOUT_MS = 60000;
const MAX_HISTORY = 6;
const HISTORY_KEY = "raider_ai_history";
const STYLES = {
  none: "",
  anime: "anime style, vibrant colors, detailed",
  render3d: "3D render, smooth lighting, high detail",
  watercolor: "watercolor painting, soft washes, paper texture",
  cyberpunk: "cyberpunk, neon lights, futuristic",
  oil: "oil painting, rich brush strokes, classic art"
};
const MESSAGES = [
  "Warming up the creative engines…",
  "Mixing colors and light…",
  "Sketching your idea…",
  "Adding fine details…",
  "Almost there, polishing pixels…"
];
const COLORS = ["#e45bc6", "#c2189b", "#ffd166", "#7bdff2", "#ffffff"];

const $ = (id) => document.getElementById(id);
const promptEl = $("prompt"), countEl = $("count"), genBtn = $("generateBtn");
const loadEl = $("loading"), barEl = $("bar"), statusEl = $("status"), timerEl = $("timer");
const sparkEl = $("particles"), errEl = $("error"), errMsgEl = $("errorMsg"), retryBtn = $("retryBtn");
const resultEl = $("result"), imgEl = $("resultImg"), confettiEl = $("confetti");
const dlBtn = $("downloadBtn"), copyBtn = $("copyBtn"), againBtn = $("againBtn");
const histWrap = $("historyWrap"), histEl = $("history"), toastEl = $("toast");
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

let style = "none", busy = false, lastFull = "", lastShown = "", current = null;
let barTimer, msgTimer, clockTimer, toastTimer, progress = 0, msgIndex = 0;

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 2200);
}

function updateCount() {
  countEl.textContent = promptEl.value.length + " / 500";
}

function startLoading() {
  progress = 0;
  msgIndex = 0;
  barEl.style.width = "0%";
  statusEl.textContent = MESSAGES[0];
  timerEl.textContent = "0s";
  loadEl.hidden = false;
  const t0 = Date.now();
  barTimer = setInterval(() => {
    progress += (90 - progress) * 0.03;
    barEl.style.width = progress.toFixed(1) + "%";
  }, 200);
  msgTimer = setInterval(() => {
    statusEl.classList.add("fade");
    setTimeout(() => {
      msgIndex = (msgIndex + 1) % MESSAGES.length;
      statusEl.textContent = MESSAGES[msgIndex];
      statusEl.classList.remove("fade");
    }, 250);
  }, 3000);
  clockTimer = setInterval(() => {
    timerEl.textContent = Math.floor((Date.now() - t0) / 1000) + "s";
  }, 1000);
}

function stopTimers() {
  clearInterval(barTimer);
  clearInterval(msgTimer);
  clearInterval(clockTimer);
}

function stopLoading() {
  stopTimers();
  loadEl.hidden = true;
}

function finishLoading() {
  stopTimers();
  barEl.style.width = "100%";
  return new Promise((r) => setTimeout(r, 350)).then(() => (loadEl.hidden = true));
}

function showError(msg, canRetry) {
  errMsgEl.textContent = msg;
  retryBtn.hidden = !canRetry;
  errEl.hidden = false;
}

function burst() {
  if (reduce.matches) return;
  for (let i = 0; i < 26; i++) {
    const s = document.createElement("span");
    const a = Math.random() * Math.PI * 2;
    const d = 70 + Math.random() * 90;
    s.style.setProperty("--dx", Math.cos(a) * d + "px");
    s.style.setProperty("--dy", Math.sin(a) * d + "px");
    s.style.background = COLORS[i % COLORS.length];
    confettiEl.appendChild(s);
    setTimeout(() => s.remove(), 1000);
  }
}

function showResult(url, shown, animate) {
  return new Promise((resolve) => {
    imgEl.onload = imgEl.onerror = () => {
      current = { url, prompt: shown };
      resultEl.hidden = false;
      resultEl.classList.remove("show");
      void resultEl.offsetWidth;
      resultEl.classList.add("show");
      if (animate) burst();
      resolve();
    };
    imgEl.src = url;
  });
}

async function generate(full, shown) {
  if (busy) return;
  busy = true;
  lastFull = full;
  lastShown = shown;
  genBtn.disabled = true;
  genBtn.textContent = "Generating…";
  errEl.hidden = true;
  resultEl.hidden = true;
  startLoading();
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: full }),
      signal: ctrl.signal
    });
    let data = null;
    try { data = await r.json(); } catch (e) {}
    if (!r.ok || !data || !data.ok || !data.url) {
      throw new Error(
        (data && data.error) ||
        (r.status === 429
          ? "Too many requests. Please wait a minute and try again."
          : "Something went wrong. Please try again.")
      );
    }
    await finishLoading();
    await showResult(data.url, shown, true);
    saveHistory(data.url, shown);
  } catch (e) {
    stopLoading();
    let msg = e.message;
    if (e.name === "AbortError") msg = "This is taking too long. Please try again.";
    else if (e instanceof TypeError) msg = "Connection problem. Check your internet and try again.";
    showError(msg || "Something went wrong. Please try again.", true);
  } finally {
    clearTimeout(to);
    busy = false;
    genBtn.disabled = false;
    genBtn.textContent = "Generate";
  }
}

function submit() {
  const t = promptEl.value.trim();
  if (!t) {
    showError("Please describe the image you want first.", false);
    promptEl.focus();
    return;
  }
  const s = STYLES[style];
  generate(s ? t + ", " + s : t, t);
}

/* ---------- History ---------- */
function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function makeThumb(url) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 640 / Math.max(im.width, im.height));
      const c = document.createElement("canvas");
      c.width = Math.round(im.width * k);
      c.height = Math.round(im.height * k);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.75));
    };
    im.onerror = reject;
    im.src = url;
  });
}

async function saveHistory(url, prompt) {
  try {
    const thumb = await makeThumb(url);
    let list = loadHistory();
    list.unshift({ prompt, thumb });
    list = list.slice(0, MAX_HISTORY);
    while (list.length) {
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
        break;
      } catch (e) {
        list.pop(); // storage full: drop the oldest
      }
    }
    renderHistory();
  } catch (e) {}
}

function renderHistory() {
  const list = loadHistory();
  histEl.textContent = "";
  histWrap.hidden = !list.length;
  list.forEach((item) => {
    const b = document.createElement("button");
    b.setAttribute("aria-label", "Open image: " + item.prompt);
    const im = document.createElement("img");
    im.src = item.thumb;
    im.alt = item.prompt;
    b.appendChild(im);
    b.addEventListener("click", () => {
      errEl.hidden = true;
      promptEl.value = item.prompt;
      updateCount();
      showResult(item.thumb, item.prompt, false).then(() =>
        resultEl.scrollIntoView({ behavior: "smooth", block: "center" })
      );
    });
    histEl.appendChild(b);
  });
}

/* ---------- Result actions ---------- */
async function download() {
  if (!current) return;
  try {
    const blob = await (await fetch(current.url)).blob();
    const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "raider-ai-" + Date.now() + "." + ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) {
    const w = window.open();
    if (w) {
      w.document.write('<img src="' + current.url + '" style="max-width:100%">');
      w.document.close();
    } else {
      toast("Long-press the image to save it");
    }
  }
}

async function copyPrompt() {
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.prompt);
  } catch (e) {
    const t = document.createElement("textarea");
    t.value = current.prompt;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand("copy"); } catch (x) {}
    t.remove();
  }
  toast("Prompt copied");
}

/* ---------- Events ---------- */
genBtn.addEventListener("click", submit);
retryBtn.addEventListener("click", () => generate(lastFull, lastShown));
dlBtn.addEventListener("click", download);
copyBtn.addEventListener("click", copyPrompt);
againBtn.addEventListener("click", () => {
  resultEl.hidden = true;
  window.scrollTo({ top: 0, behavior: "smooth" });
  promptEl.focus();
});
promptEl.addEventListener("input", updateCount);
promptEl.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    submit();
  }
});
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  promptEl.value = b.dataset.text;
  updateCount();
  promptEl.focus();
});
$("styles").addEventListener("click", (e) => {
  const b = e.target.closest(".style");
  if (!b) return;
  style = b.dataset.style;
  document.querySelectorAll(".style").forEach((s) =>
    s.setAttribute("aria-pressed", s === b ? "true" : "false")
  );
});

/* ---------- Init ---------- */
for (let i = 0; i < 10; i++) {
  const s = document.createElement("span");
  s.style.left = Math.random() * 100 + "%";
  s.style.animationDelay = Math.random() * 4 + "s";
  s.style.animationDuration = 3 + Math.random() * 2 + "s";
  sparkEl.appendChild(s);
}
updateCount();
renderHistory();
