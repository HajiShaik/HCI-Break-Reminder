/* popup.js */
const $ = (id) => document.getElementById(id);

function diag(msg) {
  $("diagBox").textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
}

// Function to display the active domain and time spent (UPDATED)
async function displayCurrentDomain() {
  const domainEl = $("domainName");
  const timeEl = $("timeSpent");
  domainEl.textContent = "Checking...";
  timeEl.textContent = "Checking...";
  
  try {
    // Send message to background.js to get the latest active domain info
    const response = await chrome.runtime.sendMessage({ type: "SBR_GET_DOMAIN_INFO" });
    const domain = response.domain;
    const time = response.time;
    
    // Check for internal/restricted pages
    if (domain.startsWith("chrome") || domain.startsWith("about") || domain.startsWith("file") || domain === "N/A" || domain === "No active tab" || domain === "Internal Page" || domain === "Invalid URL") {
      domainEl.textContent = "Internal/Restricted Page";
    } else {
      domainEl.textContent = domain;
    }
    timeEl.textContent = time;

  } catch (e) {
    domainEl.textContent = "Error Accessing Info";
    timeEl.textContent = "N/A";
  }
}

async function load() {
  const { sbr = {}, sbr_diag, sbr_last } = await chrome.storage.local.get(["sbr", "sbr_diag", "sbr_last"]);
  
  // Load settings
  $("minutes").value       = sbr.minutes ?? 25;
  $("stretch").value       = sbr.stretch ?? 20;
  $("enabled").checked     = sbr.enabled ?? true;
  $("pauseIdle").checked   = sbr.pauseIdle ?? true;
  $("tone").value          = sbr.tone ?? "calm";
  $("apiKey").value        = sbr.apiKey ?? "";

  // Load last reminder info
  if (sbr_last) {
    $("lastOrigin").textContent = sbr_last.origin || "—";
    $("lastTone").textContent   = sbr_last.tone || "—";
    $("lastText").textContent   = sbr_last.text || "—";
    $("lastTime").textContent   = new Date(sbr_last.ts).toLocaleString();
    $("lastHF").textContent     = sbr_last.hfStatus || "—";
    $("lastHFErr").textContent  = sbr_last.hfError || "—";
  } else {
    $("lastOrigin").textContent = $("lastTone").textContent =
    $("lastText").textContent = $("lastTime").textContent =
    $("lastHF").textContent = $("lastHFErr").textContent = "—";
  }

  // Load diagnostic and domain
  const statusEl = $("statusLine");
  if (statusEl) statusEl.textContent = sbr_diag ? sbr_diag : "No recent events yet.";

  displayCurrentDomain(); // Call the updated display function
  diag("Loaded settings.");
}

async function save() {
  const sbr = {
    minutes: Number($("minutes").value || 25),
    stretch: Number($("stretch").value || 20),
    enabled: $("enabled").checked,
    pauseIdle: $("pauseIdle").checked,
    tone: $("tone").value,
    apiKey: $("apiKey").value.trim()
  };
  await chrome.storage.local.set({ sbr });
  await chrome.runtime.sendMessage({ type: "SBR_RESCHEDULE" });
  diag("Saved ✓ and rescheduled.");
}

async function testLocal() {
  await chrome.runtime.sendMessage({ type: "SBR_TRIGGER_NOW", useAI: false });
  diag("Triggered local test reminder.");
}

async function testAI() {
  const ui = {
    minutes: Number($("minutes").value || 25),
    stretch: Number($("stretch").value || 20),
    enabled: $("enabled").checked,
    pauseIdle: $("pauseIdle").checked,
    tone: $("tone").value,
    apiKey: $("apiKey").value.trim()
  };

  if (!ui.apiKey) { diag("Add your Hugging Face API key first."); return; }

  const { sbr = {} } = await chrome.storage.local.get("sbr");
  await chrome.storage.local.set({ sbr: { ...sbr, ...ui } }); 

  await chrome.runtime.sendMessage({ type: "SBR_TRIGGER_NOW", useAI: true });
  diag(`Triggered AI test reminder (${ui.tone}).`);
}

$("save").addEventListener("click", save);
$("testLocal").addEventListener("click", testLocal);
$("testAI").addEventListener("click", testAI);

load();

// Refresh domain info every 5 seconds while popup is open
setInterval(displayCurrentDomain, 5000);