const ALARM = "sbrAlarm";
const DEFAULTS = {
  minutes: 25,
  stretch: 20,
  enabled: true,
  pauseIdle: true,
  tone: "calm",
  apiKey: ""
};

// State for time tracking (UPDATED for session tracking)
const TRACKING_STATE = {
  lastActiveTabId: null,
  lastActiveTime: Date.now(),
  sessionStartTime: Date.now() // ADDED: Time of the last reset (reminder or startup)
};

const LOCAL_LINES = {
  calm: [
    "Deep breath in… and out. Tiny reset? 🌿",
    "Unclench your jaw, roll your shoulders, sip water. 💧",
    "Look 20 ft away for 20 seconds; soften your gaze. 👀"
  ],
  motivational: [
    "Small break, big energy. Stand, stretch, come back stronger! 💪",
    "Reset now—fuel the next focused sprint. You’ve got this. ⚡",
    "Micro-pause = macro-wins. Move a little, return sharper. 🚀"
  ],
  focused: [
    "Pause briefly to protect your focus. Breathe and resume. 🎯",
    "Quick posture check, blink, hydrate—then back in the flow. 🧠",
    "Guard your attention: 20s stretch, then continue with intent. 🔒"
  ]
};

// NEW: Load state on startup
chrome.runtime.onInstalled.addListener(async () => {
    await loadTrackingState();
    reschedule();
});
chrome.runtime.onStartup.addListener(async () => {
    await loadTrackingState();
    reschedule();
});

// NEW: Function to load state from storage (SIMPLIFIED)
async function loadTrackingState() {
    // Session time starts fresh on startup/install
    TRACKING_STATE.sessionStartTime = Date.now();
}

// NEW: Function to save state to storage (SIMPLIFIED)
async function saveTrackingState() {
    // No persistent tracking needed for this logic.
}


chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "SBR_RESCHEDULE") reschedule();
  if (msg?.type === "SBR_TRIGGER_NOW") triggerReminder(!!msg.useAI);

  // Handler for pop-up query
  if (msg?.type === "SBR_GET_DOMAIN_INFO") {
      let currentDomain = "N/A";
      let timeSpent = "0 sec";
      
      // FIX: Calculate active time since session start
      const durationMs = Date.now() - TRACKING_STATE.sessionStartTime; 
      timeSpent = msToTime(durationMs);
      
      if (TRACKING_STATE.lastActiveTabId !== null) {
          // Use tabs.get to find the domain associated with the last tracked tabId
          chrome.tabs.get(TRACKING_STATE.lastActiveTabId, (tab) => {
              if (chrome.runtime.lastError || !tab || !tab.url) {
                  sendResponse({ domain: currentDomain, time: timeSpent });
                  return;
              }
              try {
                  const url = new URL(tab.url);
                  currentDomain = url.hostname.replace(/^www\./, "");
                  
                  // Check for internal/restricted pages
                  if (currentDomain.startsWith("chrome") || currentDomain.startsWith("about") || currentDomain.startsWith("file") || !currentDomain.includes(".")) {
                      currentDomain = "Internal Page";
                      timeSpent = "N/A";
                  }
                  
                  // The duration is already calculated above
                  sendResponse({ domain: currentDomain, time: timeSpent });
              } catch {
                  sendResponse({ domain: "Invalid URL", time: timeSpent });
              }
          });
      } else {
           sendResponse({ domain: "No active tab", time: timeSpent });
      }
      return true; // Indicates response will be sent asynchronously
  }
});

// --- TRACKING FUNCTIONS --- 
function msToTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    
    if (minutes > 0) {
        return `${minutes} min${seconds > 0 ? ` ${seconds} sec` : ''}`;
    }
    return `${totalSeconds} sec`;
}

// FIX: Simplified to only update active tab info, removing domain tracking logic
function updateDuration(newTabId, newTime) {
  // Update current tracking state
  TRACKING_STATE.lastActiveTime = newTime;
  TRACKING_STATE.lastActiveTabId = newTabId;
}

// Listeners for tracking
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateDuration(activeInfo.tabId, Date.now());
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Browser is minimized or focus is lost
    updateDuration(null, Date.now());
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId: windowId });
    if (tabs.length > 0) {
      updateDuration(tabs[0].id, Date.now());
    }
  } catch {
    //
  }
});

// --- END TRACKING FUNCTIONS ---

async function getSettings() {
  const { sbr } = await chrome.storage.local.get("sbr");
  return { ...DEFAULTS, ...(sbr || {}) };
}

async function reschedule() {
  const s = await getSettings();
  await chrome.alarms.clear(ALARM);
  if (!s.enabled) return;
  chrome.alarms.create(ALARM, { delayInMinutes: s.minutes, periodInMinutes: s.minutes });
  logDiag(`Rescheduled every ${s.minutes} min (tone: ${s.tone}, idlePause: ${s.pauseIdle}).`);
}

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== ALARM) return;
  triggerReminder(true); 
});

function getLocalLine(tone) {
  const pool = LOCAL_LINES[tone] || LOCAL_LINES.calm;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function triggerReminder(preferAI) {
  const s = await getSettings();
  if (!s.enabled) { logDiag("Skipped: disabled."); return; }

  if (s.pauseIdle) {
    const state = await chrome.idle.queryState(60);
    if (state !== "active") { logDiag(`Skipped: system is ${state}.`); return; }
  }
  
  // --- START ACTIVE TAB INFO GATHERING ---
  const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const currentTab = activeTabs[0];

  let currentDomain = "N/A";
  let timeString = "N/A";

  if (currentTab && currentTab.url) {
      // Update duration one last time before calculating final metrics
      updateDuration(currentTab.id, Date.now()); 
      try {
          const url = new URL(currentTab.url);
          currentDomain = url.hostname.replace(/^www\./, "");
          
          // FIX: Calculate time since session start
          const durationMs = Date.now() - TRACKING_STATE.sessionStartTime; 
          timeString = msToTime(durationMs);
          
          if (currentDomain.startsWith("chrome") || currentDomain.startsWith("about") || currentDomain.startsWith("file") || !currentDomain.includes(".")) {
              currentDomain = "Internal Page";
              timeString = "N/A";
          }
      } catch (e) {
          currentDomain = "Invalid URL";
          timeString = "N/A";
      }
  }
  // --- END ACTIVE TAB INFO GATHERING ---

  const prefer = !!preferAI && !!s.apiKey;
  let aiText = null, hfStatus = "skipped", hfError = "";

  if (prefer) {
    try {
      const out = await hfMessage(s.tone, s.apiKey);
      aiText = out.text;
      hfStatus = out.status; 
      hfError = out.error || "";
      if (hfStatus !== "ok") logDiag(`HF error: ${hfError}`);
    } catch (e) {
      hfStatus = "error";
      hfError = e?.message || String(e);
      logDiag(`HF error: ${hfError}`);
    }
  }

  const origin = (prefer && aiText) ? "AI" : "local";
  const text = aiText && aiText.trim() ? sanitize(aiText) : getLocalLine(s.tone);

  const last = { origin, tone: s.tone, text, ts: Date.now(), hfStatus, hfError };
  await chrome.storage.local.set({ sbr_last: last });

  // Show overlay (PASSING DOMAIN AND DURATION)
  const ok = await showOverlayOnEligibleTab(text, s.stretch, origin, currentDomain, timeString);
  if (!ok) { logDiag("No eligible tab to display overlay. Open any https page and try again."); return; }
  
  // FIX: Reset the session timer after a reminder is successfully displayed
  TRACKING_STATE.sessionStartTime = Date.now(); 

  logDiag(`Displayed reminder (${origin}).`);
}

function sanitize(str) {
  return String(str).replace(/\s+/g, " ").trim().slice(0, 240);
}

async function hfMessage(tone, apiKey) {
  const prompts = {
    calm: "Write one sentence (max 25 words) that gently reminds a computer user to take a soothing micro-break. Avoid emojis.",
    motivational: "Write one sentence (max 25 words) that energetically motivates a short break to recharge. Avoid emojis.",
    focused: "Write one sentence (max 25 words) that keeps the user's focus but reminds them to take a mindful micro-break. Avoid emojis."
  };
  const prompt = prompts[tone] || prompts.calm;
  
  // FIX: CORRECTED endpoint URL (Removed the invalid "/hf-inference" path segment)
  const resp = await fetch("https://router.huggingface.co/models/microsoft/Phi-3-mini-4k-instruct", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      inputs: prompt,
      parameters: { max_new_tokens: 48, temperature: 0.7, return_full_text: false },
      options: { wait_for_model: true }
    })
  });

  const raw = await resp.text();
  if (!resp.ok) {
    const msg = raw.slice(0, 300);
    return { status: "error", error: `HTTP ${resp.status}: ${msg}` };
  }

  let data = null;
  try { data = JSON.parse(raw); } catch { /* keep null */ }

  if (data && data.error) return { status: "error", error: data.error };

  let text = null;
  if (Array.isArray(data) && data[0]?.generated_text) text = data[0].generated_text;
  else if (data?.generated_text) text = data.generated_text;
  else if (typeof data === "string") text = data;
  else if (!data) text = raw; // last resort

  if (!text || !text.trim()) return { status: "error", error: "Empty response from model." };
  return { status: "ok", text };
}

// showOverlayOnEligibleTab now passes domain and duration
async function showOverlayOnEligibleTab(text, stretch, origin, domain, duration) {
  const tab = await getEligibleTab();
  if (!tab || tab.id == null) return false;
  try {
    // Pass new data fields
    await chrome.tabs.sendMessage(tab.id, { type: "SBR_SHOW", text, stretch, origin, domain, duration });
    return true;
  } catch (e) {
    logDiag(`SendMessage failed on ${tab.url || "unknown"}: ${e?.message || e}`);
    return false;
  }
}

async function getEligibleTab() {
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
  const badSchemes = ["chrome:", "edge:", "about:", "devtools:", "chrome-extension:"];
  const badHosts = ["chrome.google.com"];

  // Prefer active tab first
  for (const t of tabs) {
    if (!t.active) continue;
    if (!t.url) continue;
    if (badSchemes.some(s => t.url.startsWith(s))) continue;
    try {
      const u = new URL(t.url);
      if (badHosts.includes(u.host)) continue;
      return t;
    } catch { continue; }
  }
  // Fallback to any http/https tab
  for (const t of tabs) {
    if (!t.url) continue;
    if (badSchemes.some(s => t.url.startsWith(s))) continue;
    try {
      const u = new URL(t.url);
      if (badHosts.includes(u.host)) continue;
      if (u.protocol === "https:" || u.protocol === "http:") return t;
    } catch { continue; }
  }
  return null;
}

function logDiag(msg) {
  chrome.storage.local.set({ sbr_diag: `[${new Date().toLocaleTimeString()}] ${msg}` });
}