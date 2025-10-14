// popup.js — offline settings + diagnostics

const el = (id) => document.getElementById(id);

async function load() {
  const { sbr = {}, diag = {} } = await chrome.storage.local.get(["sbr", "diag"]);
  el("minutes").value = sbr.minutesBetween ?? 25;
  el("stretch").value = sbr.stretchSeconds ?? 20;
  el("enabled").checked = sbr.enabled ?? true;
  el("pauseIdle").checked = sbr.pauseIdle ?? true;
  renderDiag(diag);
}

function renderDiag(d = {}) {
  const msg = [
    `<b>Last OK:</b> ${d.lastOk ?? "—"}`,
    `<b>Last Error:</b> ${d.lastError ?? "—"}`,
    `<b>Last Message:</b> ${d.lastMsg ?? "—"}`
  ].join("<br>");
  el("diagBox").innerHTML = msg;
}

async function save() {
  const minutesBetween = Number(el("minutes").value);
  const stretchSeconds = Number(el("stretch").value);
  const enabled = el("enabled").checked;
  const pauseIdle = el("pauseIdle").checked;

  await chrome.storage.local.set({
    sbr: { minutesBetween, stretchSeconds, enabled, pauseIdle }
  });
  await chrome.runtime.sendMessage({ type: "SBR_RESCHEDULE" });
}

el("save").addEventListener("click", async () => {
  await save();
  await chrome.runtime.sendMessage({ type: "SBR_GET_DIAG" });
  window.close();
});

el("testLocal").addEventListener("click", async () => {
  await save();
  await chrome.runtime.sendMessage({ type: "SBR_TRIGGER_LOCAL" });
  setTimeout(() => chrome.runtime.sendMessage({ type: "SBR_GET_DIAG" }), 600);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "SBR_DIAG") renderDiag(msg.diag || {});
});

load();
