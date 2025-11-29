(function injectOverlay() {
  if (window.__SBR_OVERLAY_INJECTED__) return;
  window.__SBR_OVERLAY_INJECTED__ = true;

  // Try to inject overlay.js (page context)
  const script = document.createElement("script");
  script.src = chrome.runtime.getURL("overlay.js");
  script.type = "text/javascript";
  script.onload = () => script.remove();
  (document.head || document.documentElement).appendChild(script);

  // Ensure stylesheet (for both overlay.js and fallback)
  const haveStyles = [...document.querySelectorAll('link[rel="stylesheet"]')]
    .some(l => l.href.includes("Styles.css"));
  if (!haveStyles) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = chrome.runtime.getURL("Styles.css");
    (document.head || document.documentElement).appendChild(link);
  }
})();

// Lightweight fallback renderer (runs in content-script world)
// UPDATED: Added domain and duration arguments
function fallbackShowOverlay(text, seconds = 20, origin = "local", domain = "N/A", duration = "N/A") {
  // If overlay.js provided a global handler, let it handle
  if (window.SBROverlay && typeof window.SBROverlay.show === "function") {
    // Pass new data fields to the page-context handler
    window.postMessage({ 
        type: "SBR_SHOW_FROM_CS", 
        payload: { text, seconds, origin, domain, duration } 
    }, "*");
    return;
  }

  // Minimal DOM (mirrors overlay styles)
  const existing = document.getElementById("sbr-overlay");
  if (existing) existing.remove();

  const root = document.createElement("div");
  root.id = "sbr-overlay";

  const card = document.createElement("div");
  card.className = "sbr-card";

  const header = document.createElement("div");
  header.className = "sbr-header";

  const icon = document.createElement("div");
  icon.className = "sbr-icon";
  icon.textContent = "⏱️";

  const title = document.createElement("div");
  title.className = "sbr-title";
  title.textContent = "Micro-break";

  const badge = document.createElement("div");
  badge.className = "sbr-badge";
  badge.textContent = origin === "AI" ? "AI message" : "Local message";

  header.appendChild(icon);
  header.appendChild(title);
  header.appendChild(badge);

  const p = document.createElement("div");
  p.className = "sbr-text";
  p.textContent = text || "Time for a micro-break.";

  card.appendChild(header);
  card.appendChild(p);

  // NEW: Display site tracking in fallback
  if (domain !== "N/A" && domain !== "Internal Page" && domain !== "Invalid URL") {
      const tracking = document.createElement("div");
      tracking.className = "sbr-diag";
      tracking.style.marginTop = "10px";
      tracking.style.marginBottom = "10px";
      tracking.style.padding = "8px";
      tracking.style.textAlign = "center";
      tracking.innerHTML = `<strong>Current Site:</strong> ${domain} | <strong>Time Active:</strong> ${duration}`;
      card.appendChild(tracking);
  }

  const countdown = document.createElement("div");
  countdown.className = "sbr-countdown";

  const left = document.createElement("div");
  left.className = "sbr-count-ring";
  const secs = document.createElement("div");
  secs.className = "sbr-seconds";
  secs.textContent = String(seconds);
  left.appendChild(secs); // simpler fallback; no SVG ring

  const right = document.createElement("div");
  const actions = document.createElement("div");
  actions.className = "sbr-actions";

  const btnSkip = document.createElement("button");
  btnSkip.className = "ghost";
  btnSkip.textContent = "Dismiss";
  btnSkip.onclick = () => root.remove();

  const btnStart = document.createElement("button");
  btnStart.textContent = `Start ${seconds}s stretch`;

  const progress = document.createElement("div");
  progress.className = "sbr-progress";
  const bar = document.createElement("div");
  bar.className = "sbr-bar";
  progress.appendChild(bar);

  let timer = null, elapsed = 0;
  btnStart.onclick = () => {
    btnStart.disabled = true;
    const start = Date.now();
    const total = seconds * 1000;
    timer = setInterval(() => {
      elapsed = Date.now() - start;
      const remain = Math.max(0, seconds - Math.floor(elapsed / 1000));
      secs.textContent = String(remain);
      const ratio = Math.min(1, elapsed / total);
      bar.style.width = `${Math.round(ratio * 100)}%`;
      if (elapsed >= total) {
        clearInterval(timer);
        root.remove();
      }
    }, 250);
  };

  actions.appendChild(btnStart);
  actions.appendChild(btnSkip);
  right.appendChild(actions);

  countdown.appendChild(left);
  countdown.appendChild(right);

  card.appendChild(countdown);
  card.appendChild(progress);

  root.appendChild(card);
  (document.documentElement || document.body).appendChild(root);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "SBR_SHOW") {
    // UPDATED: Grab new fields from background.js
    const { text, stretch, origin, domain, duration } = msg;

    // Try page-context handler first
    window.postMessage({ type: "SBR_SHOW_FROM_CS", payload: { text, stretch, origin, domain, duration } }, "*");

    // Also render via fallback (covers sites that block injected <script>)
    fallbackShowOverlay(text, stretch, origin, domain, duration);
  }
});