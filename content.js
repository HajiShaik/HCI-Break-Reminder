// content.js — overlay with live 20s countdown, circular progress, and lead icon.
let sbrRoot = null;
let sbrTimer = null;

function ringSvg() {
  // 48px circle, stroke animates by setting stroke-dashoffset
  return `
  <svg class="sbr-ring" viewBox="0 0 48 48" width="60" height="60" aria-hidden="true">
    <circle class="sbr-ring-bg" cx="24" cy="24" r="21" />
    <circle class="sbr-ring-fg" cx="24" cy="24" r="21" />
  </svg>`;
}

function ensureOverlay() {
  if (sbrRoot && document.body.contains(sbrRoot)) return sbrRoot;

  sbrRoot = document.createElement("div");
  sbrRoot.id = "sbr-overlay";
  sbrRoot.innerHTML = `
    <div class="sbr-card" role="dialog" aria-live="assertive">
      <div class="sbr-header">
        <div id="sbr-icon" class="sbr-icon" aria-hidden="true">⏱️</div>
        <div class="sbr-title">Break Time</div>
      </div>

      <div class="sbr-text" id="sbr-text"></div>

      <div class="sbr-countdown">
        <div class="sbr-count-ring">${ringSvg()}</div>
        <div class="sbr-seconds" id="sbr-seconds">20</div>
      </div>

      <div class="sbr-actions">
        <button id="sbr-restart" title="Restart 20s">↺ Restart</button>
        <button id="sbr-dismiss" class="ghost">Dismiss</button>
      </div>
      <div class="sbr-progress" id="sbr-progress" hidden>
        <div class="sbr-bar" id="sbr-bar"></div>
      </div>
    </div>
  `;
  document.body.appendChild(sbrRoot);

  sbrRoot.querySelector("#sbr-dismiss").addEventListener("click", () => {
    stopCountdown();
    sbrRoot.remove();
    sbrRoot = null;
  });

  sbrRoot.querySelector("#sbr-restart").addEventListener("click", () => {
    const total = Number(sbrRoot.dataset.seconds || 20);
    startCountdown(total);
  });

  return sbrRoot;
}

function stopCountdown() {
  if (sbrTimer) {
    clearInterval(sbrTimer);
    sbrTimer = null;
  }
}

function startCountdown(totalSeconds) {
  stopCountdown();

  const secsEl = sbrRoot.querySelector("#sbr-seconds");
  const ring = sbrRoot.querySelector(".sbr-ring-fg");
  const perimeter = 2 * Math.PI * 21; // r=21 from SVG
  ring.style.strokeDasharray = `${perimeter}`;
  ring.style.strokeDashoffset = "0";

  let remaining = totalSeconds;
  const tickMs = 1000;

  // initialize display
  secsEl.textContent = String(remaining);

  sbrTimer = setInterval(() => {
    remaining -= 1;
    if (remaining < 0) remaining = 0;
    secsEl.textContent = String(remaining);

    const pct = 1 - (remaining / totalSeconds);
    ring.style.strokeDashoffset = String(pct * perimeter);

    if (remaining <= 0) {
      stopCountdown();
      // subtle completion anim: fill progress bar once
      const prog = sbrRoot.querySelector("#sbr-progress");
      const bar = sbrRoot.querySelector("#sbr-bar");
      prog.hidden = false;
      bar.style.width = "100%";
      setTimeout(() => {
        // auto-dismiss after a moment
        if (sbrRoot) sbrRoot.remove();
        sbrRoot = null;
      }, 800);
    }
  }, tickMs);
}

function chooseIconFromMessage(msg) {
  const m = (msg || "").toLowerCase();
  if (m.includes("eyes") || m.includes("focus")) return "👀";
  if (m.includes("neck")) return "💆‍♂️";
  if (m.includes("shoulder")) return "💪";
  if (m.includes("hip")) return "🦵";
  if (m.includes("wrist") || m.includes("hands")) return "🤲";
  if (m.includes("breathe") || m.includes("inhale") || m.includes("exhale")) return "🫁";
  if (m.includes("back") || m.includes("posture")) return "🧘";
  return "⏱️";
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "SBR_SHOW") return;
  const mount = ensureOverlay();

  const total = Number(msg.seconds || 20);
  mount.dataset.seconds = String(total);

  // Message + icon
  const text = (msg.message || "Time for a quick reset.").slice(0, 160);
  mount.querySelector("#sbr-text").textContent = text;
  const lead = msg.icon || chooseIconFromMessage(text);
  mount.querySelector("#sbr-icon").textContent = lead;

  // Start the countdown immediately
  startCountdown(total);
});
