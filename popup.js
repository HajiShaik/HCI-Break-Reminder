// popup.js — offline settings + diagnostics

/**
 * Convenience helper to fetch an element by id.
 * @param {string} id
 * @returns {HTMLElement}
 */
const el = (id) => document.getElementById(id);

/**
 * Loads current settings/diagnostics from chrome.storage and
 * populates the popup controls. Uses sensible defaults when absent.
 */
async function load() {
  const { sbr = {}, diag = {} } = await chrome.storage.local.get(["sbr", "diag"]);
  el("minutes").value = sbr.minutesBetween ?? 25;
  el("stretch").value = sbr.stretchSeconds ?? 20;
  el("enabled").checked = sbr.enabled ?? true;
  el("pauseIdle").checked = sbr.pauseIdle ?? true;
  renderDiag(diag);
}

/**
 * Renders a compact diagnostics panel showing last OK path,
 * last error message (if any), and last reminder text generated.
 * @param {{lastOk?: string, lastError?: string, lastMsg?: string}} d
 */
function renderDiag(d = {}) {
  const msg = [
    `<b>Last OK:</b> ${d.lastOk ?? "—"}`,
    `<b>Last Error:</b> ${d.lastError ?? "—"}`,
    `<b>Last Message:</b> ${d.lastMsg ?? "—"}`
  ].join("<br>");
  el("diagBox").innerHTML = msg;
}

/**
 * Reads values from the popup controls and persists them to storage.
 * Also asks the service worker to reschedule the alarm based on new settings.
 */
async function save() {
  // Read form values; Number(...) gracefully handles numeric strings.
  const minutesBetween = Number(el("minutes").value);
  const stretchSeconds = Number(el("stretch").value);
  const enabled = el("enabled").checked;
  const pauseIdle = el("pauseIdle").checked;

  // Persist under key "sbr" (background merges with defaults on read).
  await chrome.storage.local.set({
    sbr: { minutesBetween, stretchSeconds, enabled, pauseIdle }
  });

  // Notify background to recreate its alarm with current config.
  await chrome.runtime.sendMessage({ type: "SBR_RESCHEDULE" });
}

/* ---------- UI wiring ---------- */

/**
 * Save + refresh diagnostics, then close the popup.
 * (Closing is optional UX; remove window.close() if you want the popup to stay.)
 */
el("save").addEventListener("click", async () => {
  await save();
  await chrome.runtime.sendMessage({ type: "SBR_GET_DIAG" });
  window.close();
});

/**
 * Save, trigger an immediate local reminder, then request updated diagnostics.
 * Slight delay gives the background time to update DIAG before we fetch it.
 */
el("testLocal").addEventListener("click", async () => {
  await save();
  await chrome.runtime.sendMessage({ type: "SBR_TRIGGER_LOCAL" });
  setTimeout(() => chrome.runtime.sendMessage({ type: "SBR_GET_DIAG" }), 600);
});

/**
 * Listen for DIAG updates pushed by the background and render immediately.
 * Message shape: { type: "SBR_DIAG", diag: {...} }
 */
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "SBR_DIAG") renderDiag(msg.diag || {});
});

/**
 * Initialize the popup on open: load settings and diagnostics.
 */
load();
