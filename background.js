// background.js — MV3 service worker (OFFLINE ONLY)
// Local generator + diagnostics + safe messaging + restricted-tab detection + countdown-aware fallback.

/**
 * Alarm name used by chrome.alarms
 * Keep this stable; changing it would orphan existing alarms until onInstalled.
 */
const ALARM = "sbrAlarm";

/**
 * These are merged with any stored settings in chrome.storage.local under key "sbr".
 * Default settings for the extension.
 * These are merged with any stored settings in chrome.storage.local under key "sbr".
 */
const DEFAULTS = {
  minutesBetween: 25, // frequency of reminders (minutes)
  enabled: true,      // master on/off toggle
  pauseIdle: true,    // pause when user is idle (via chrome.idle)
  stretchSeconds: 20  // seconds shown on the countdown overlay
};

/**
 * Simple in-memory diagnostic snapshot.
 * A copy is mirrored into chrome.storage.local as { diag: ... } for the popup/options UI.
 */
const DIAG = { lastError: null, lastOk: null, lastMsg: null };

/**
 * URLs where content scripts can’t run or we shouldn’t inject overlays.
 * - Built-in browser pages (chrome://, edge://, etc.)
 * - Chrome Web Store
 * - Other extensions (chrome-extension://)
 */
const RESTRICTED_SCHEMES = /^(chrome:\/\/|edge:\/\/|about:|brave:\/\/|vivaldi:\/\/)/i;
const RESTRICTED_HOSTS = [/^https?:\/\/chromewebstore\.google\.com/i];

/**
 * Returns true if the given tab is a restricted page for injection.
 * @param {chrome.tabs.Tab} tab
 */
function isRestrictedTab(tab) {
  const url = tab?.url || "";
  if (!url) return true; // no URL means nothing to inject into
  if (RESTRICTED_SCHEMES.test(url)) return true;
  if (RESTRICTED_HOSTS.some(rx => rx.test(url))) return true;
  if (url.startsWith("chrome-extension://")) return true;
  return false;
}

/**
 * Loads user settings from storage and overlays defaults for any missing fields.
 * @returns {Promise<typeof DEFAULTS>}
 */
async function getSettings() {
  const { sbr = {} } = await chrome.storage.local.get(["sbr"]);
  return { ...DEFAULTS, ...sbr };
}

/**
 * Clears and recreates the repeating alarm according to current settings.
 * Also updates DIAG with a friendly status string for the UI.
 */
async function reschedule() {
  const s = await getSettings();
  await chrome.alarms.clear(ALARM);

  // If disabled, just record a diagnostic line and exit.
  if (!s.enabled) {
    await chrome.storage.local.set({ diag: { ...DIAG, lastOk: "disabled" } });
    return;
  }

  // Validate/normalize the period; enforce a minimum of 1 minute to avoid spam.
  const periodInMinutes = Math.max(1, Number(s.minutesBetween) || 25);

  await chrome.alarms.create(ALARM, { periodInMinutes });
  await chrome.storage.local.set({ diag: { ...DIAG, lastOk: `alarm@${periodInMinutes}m` } });
}

/**
 * Pure local generator (no network) that builds a compact, varied reminder string
 * and an appropriate leading icon. Message is capped at 160 chars for brevity.
 * @param {number} stretchSeconds
 * @returns {{ message: string, icon: string }}
 */
function generateLocalReminder(stretchSeconds) {
  const h = new Date().getHours();
  const tod = h < 11 ? "morning" : h < 16 ? "afternoon" : h < 20 ? "evening" : "late";

  // Small pool of micro-actions; safe to expand later.
  const snippets = [
    { text: `Stand and unlock hips; ${stretchSeconds}s hip flexor stretch.`, icon: "🦵" },
    { text: `Rest eyes 20s at 20ft; ${stretchSeconds}s shoulder rolls.`, icon: "👀" },
    { text: `Relax jaw and brow; ${stretchSeconds}s neck tilt left/right.`, icon: "💆‍♂️" },
    { text: `Unround your back; ${stretchSeconds}s thoracic extension at chair.`, icon: "🪑" },
    { text: `Shake out hands; ${stretchSeconds}s wrist circles, deep breath.`, icon: "🤲" },
    { text: `Open chest; ${stretchSeconds}s doorway pec stretch, slow breathing.`, icon: "🫁" },
    { text: `Loosen legs; ${stretchSeconds}s calf stretch at wall.`, icon: "🧱" },
    { text: `Unclench shoulders; ${stretchSeconds}s inhale–exhale, drop them down.`, icon: "🧘‍♀️" }
  ];
  const starters = [
    `Quick ${tod} reset: `,
    `Micro-break time: `,
    `Tiny pause: `,
    `Thirty-second refresh: `,
    `Give your body a minute: `
  ];

  const s = starters[Math.floor(Math.random() * starters.length)];
  const pick = snippets[Math.floor(Math.random() * snippets.length)];
  const msg = `${s}${pick.text}`.trim();
  return { message: msg.length > 160 ? msg.slice(0, 160) : msg, icon: pick.icon };
}

/**
 * Safe sendMessage wrapper with a short timeout, so we don’t hang if no content script is present.
 * @param {number} tabId
 * @param {any} payload
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} true if message delivered (no exception within timeout)
 */
async function sendMessageSafe(tabId, payload, timeoutMs = 300) {
  try {
    const p = chrome.tabs.sendMessage(tabId, payload);
    const t = new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs));
    await Promise.race([p, t]);
    return true;
  } catch {
    return false; // timeout or runtime error -> let caller fall back to injection
  }
}

/**
 * Attempts to show the overlay on the active tab:
 *  1) Tries messaging a ready content script (fast path).
 *  2) If that fails, injects a self-contained fallback (with countdown) via chrome.scripting.
 * Also records a status path ("content-script" | "fallback-injection" | "restricted" | "blocked").
 *
 * @param {string} message
 * @param {number} seconds
 * @param {string} icon
 * @returns {Promise<"content-script"|"fallback-injection"|"restricted"|"blocked">}
 */
async function showOverlayOnActiveTab(message, seconds, icon) {
  // Get currently active tab in the current window
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) throw new Error("No active tab to show overlay");

  // We can’t inject into browser-internal or restricted pages
  if (isRestrictedTab(tab)) {
    const msg = `Active tab is restricted (${tab.url}). Open a normal https page and try again.`;
    DIAG.lastError = msg;
    await chrome.storage.local.set({ diag: { ...DIAG } });
    return "restricted";
  }

  // Fast path: message the content script if it’s loaded on this page
  const delivered = await sendMessageSafe(tab.id, { type: "SBR_SHOW", message, seconds, icon });
  if (delivered) return "content-script";

  // —— FALLBACK with full countdown (fixed order / no TDZ issue) ——
  // If no content script responded, inject a fully self-contained overlay.
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      /**
       * The injected function runs in the page context.
       * It builds a minimal overlay, CSS inlined, and starts a ring countdown.
       * NOTE: Everything needed is bundled here—no external CSS/JS required.
       */
      func: (msg, secs, leadIcon) => {
        // Helpers & state FIRST (so no TDZ on let sbrTimer)
        let sbrTimer = window.__sbrTimer || null;

        function stopCountdown() {
          if (sbrTimer) { clearInterval(sbrTimer); sbrTimer = null; window.__sbrTimer = null; }
        }

        // Try to choose a relevant emoji if none provided
        function chooseIconFromMessage(m) {
          const t = (m || "").toLowerCase();
          if (t.includes("eyes") || t.includes("focus")) return "👀";
          if (t.includes("neck")) return "💆‍♂️";
          if (t.includes("shoulder")) return "💪";
          if (t.includes("hip")) return "🦵";
          if (t.includes("wrist") || t.includes("hands")) return "🤲";
          if (t.includes("breathe") || t.includes("inhale") || t.includes("exhale")) return "🫁";
          if (t.includes("back") || t.includes("posture")) return "🧘";
          return "⏱️";
        }

        // Drives the numeric countdown and the circular ring progress
        function startCountdown(rootEl, totalSeconds) {
          stopCountdown();
          const secsEl = rootEl.querySelector("#sbr-seconds");
          const ring = rootEl.querySelector(".sbr-ring-fg");
          const perimeter = 2 * Math.PI * 21; // r=21 for the SVG circle

          ring.style.strokeDasharray = `${perimeter}`;
          ring.style.strokeDashoffset = "0";

          let remaining = totalSeconds;
          secsEl.textContent = String(remaining);

          sbrTimer = setInterval(() => {
            remaining -= 1;
            if (remaining < 0) remaining = 0;
            secsEl.textContent = String(remaining);

            // Advance the ring based on elapsed percentage
            const pct = 1 - (remaining / totalSeconds);
            ring.style.strokeDashoffset = String(pct * perimeter);

            // When countdown finishes, briefly show a completion bar then remove overlay
            if (remaining <= 0) {
              stopCountdown();
              const prog = rootEl.querySelector("#sbr-progress");
              const bar = rootEl.querySelector("#sbr-bar");
              prog.hidden = false;
              bar.style.width = "100%";
              setTimeout(() => { rootEl.remove(); }, 800);
            }
          }, 1000);

          // persist timer so reinjections don't double-run
          window.__sbrTimer = sbrTimer;
        }

        // Inline style (self-contained)
        const styleId = "sbr-inline-style";
        if (!document.getElementById(styleId)) {
          const st = document.createElement("style");
          st.id = styleId;
          st.textContent = `
#sbr-overlay{position:fixed;inset:0;display:grid;place-items:center;z-index:2147483647;background:rgba(4,8,20,.45);font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,Inter,sans-serif}
.sbr-card{width:min(460px,92vw);background:#141a2a;color:#eaf0ff;border:1px solid #2a334a;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.4);padding:16px}
.sbr-header{display:flex;align-items:center;gap:10px;margin-bottom:6px}
.sbr-icon{font-size:22px;line-height:1;width:26px;text-align:center}
.sbr-title{font-size:18px;font-weight:700}
.sbr-text{font-size:15px;line-height:1.35;margin:8px 0 12px}
.sbr-countdown{display:grid;grid-template-columns:60px 1fr;align-items:center;gap:12px;margin-bottom:10px}
.sbr-count-ring{position:relative;width:60px;height:60px}
.sbr-seconds{font-size:28px;font-weight:800;letter-spacing:.5px}
.sbr-ring{transform:rotate(-90deg)}
.sbr-ring-bg{fill:none;stroke:#0f1a31;stroke-width:6}
.sbr-ring-fg{fill:none;stroke:#8fb1ff;stroke-width:6;stroke-linecap:round;stroke-dasharray:0;stroke-dashoffset:0;transition:stroke-dashoffset .25s linear}
.sbr-actions{display:flex;gap:8px}
.sbr-actions button{padding:8px 10px;border:none;border-radius:10px;background:#8fb1ff;color:#0a0a0a;cursor:pointer;font-weight:600}
.sbr-actions .ghost{background:#2a334a;color:#eaf0ff}
.sbr-progress{height:8px;background:#10172b;border-radius:999px;overflow:hidden;margin-top:12px;border:1px solid #2a334a}
.sbr-bar{height:100%;width:0%;background:#8fb1ff;transition:width .2s linear}
          `;
          document.head.appendChild(st);
        }

        // Build (or reuse) overlay root
        let root = document.getElementById("sbr-overlay");
        if (root && !document.body.contains(root)) root = null;
        if (!root) {
          root = document.createElement("div");
          root.id = "sbr-overlay";
          root.innerHTML = `
            <div class="sbr-card" role="dialog" aria-live="assertive">
              <div class="sbr-header">
                <div id="sbr-icon" class="sbr-icon" aria-hidden="true">⏱️</div>
                <div class="sbr-title">Break Time</div>
              </div>
              <div class="sbr-text" id="sbr-text"></div>
              <div class="sbr-countdown">
                <div class="sbr-count-ring">
                  <svg class="sbr-ring" viewBox="0 0 48 48" width="60" height="60" aria-hidden="true">
                    <circle class="sbr-ring-bg" cx="24" cy="24" r="21" />
                    <circle class="sbr-ring-fg" cx="24" cy="24" r="21" />
                  </svg>
                </div>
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
          document.body.appendChild(root);

          // Wire up actions
          root.querySelector("#sbr-dismiss").addEventListener("click", () => {
            stopCountdown();
            root.remove();
          });
          root.querySelector("#sbr-restart").addEventListener("click", () => {
            const total = Number(root.dataset.seconds || 20);
            startCountdown(root, total);
          });
        }

        // Fill dynamic content and start the countdown
        root.dataset.seconds = String(secs || 20);
        const text = (msg || "Time for a quick reset.").slice(0, 160);
        root.querySelector("#sbr-text").textContent = text;
        root.querySelector("#sbr-icon").textContent = leadIcon || chooseIconFromMessage(text);
        startCountdown(root, Number(root.dataset.seconds || 20));
      },
      args: [message, seconds, icon]
    });
    return "fallback-injection";
  } catch {
    // Injection blocked (e.g., site opted out of scripting); record a helpful diagnostic.
    const msg = `Scripting injection blocked on this page (${tab.url}). Open a normal https page.`;
    DIAG.lastError = msg;
    await chrome.storage.local.set({ diag: { ...DIAG } });
    return "blocked";
  }
}

/**
 * Uses chrome.idle to determine whether to pause reminders.
 * @param {boolean} pauseIdle
 * @returns {Promise<boolean>} true if we should proceed (user active or pauseIdle=false)
 */
async function isUserActive(pauseIdle) {
  if (!pauseIdle) return true;
  try {
    const state = await chrome.idle.queryState(60); // 60s threshold for idleness
    return state === "active";
  } catch {
    // Some environments (or missing permission) may throw; fail open to avoid silencing reminders.
    return true;
  }
}

/**
 * Main reminder flow:
 *  - Honor enabled flag
 *  - Optionally skip if user is idle
 *  - Generate a local message
 *  - Show overlay via content script or fallback injection
 *  - Update diagnostics for UI debug
 */
async function triggerReminder() {
  const s = await getSettings();
  if (!s.enabled) return;
  if (!(await isUserActive(s.pauseIdle))) return;

  try {
    const pick = generateLocalReminder(s.stretchSeconds);
    const path = await showOverlayOnActiveTab(pick.message, s.stretchSeconds, pick.icon);
    DIAG.lastOk = `shown:${path}`;
    DIAG.lastMsg = pick.message;
    DIAG.lastError = null;
    await chrome.storage.local.set({ diag: { ...DIAG } });
  } catch (err) {
    DIAG.lastError = err?.message || String(err);
    await chrome.storage.local.set({ diag: { ...DIAG } });
  }
}

/* ---------- Lifecycle & event wiring (MV3 service worker) ---------- */

// Recreate alarms when the extension is installed/updated or the browser starts.
chrome.runtime.onInstalled.addListener(reschedule);
chrome.runtime.onStartup.addListener(reschedule);

// Handle our periodic alarm.
chrome.alarms.onAlarm.addListener(a => { if (a.name === ALARM) triggerReminder(); });

/**
 * Lightweight runtime message handling for UI components (popup/options) or dev tools.
 * Supported types:
 * - SBR_RESCHEDULE: re-create alarm with current settings
 * - SBR_TRIGGER_LOCAL: fire an immediate local reminder
 * - SBR_GET_DIAG: request latest diagnostics; responds with SBR_DIAG
 */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "SBR_RESCHEDULE") reschedule();
  if (msg?.type === "SBR_TRIGGER_LOCAL") triggerReminder();
  if (msg?.type === "SBR_GET_DIAG") chrome.storage.local.get(["diag"]).then(v => {
    chrome.runtime.sendMessage({ type: "SBR_DIAG", diag: v.diag || {} });
  });
  return false; // no async response channel kept open
});
