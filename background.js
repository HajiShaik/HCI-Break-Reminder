const AI = {
  provider: "hf",
  hf: {
    apiKey: null, 
    model: "meta-llama/Meta-Llama-3.1-8B-Instruct"
  }
};

const ALARM = "sbrAlarm";

const DEFAULTS = {
  minutesBetween: 25,
  enabled: true,
  pauseIdle: true,
  stretchSeconds: 20,
  theme: "calm",
  quietStartHour: 22,
  quietEndHour: 8,
  apiKey: "" 
};

const LOCAL_LINES = [
  "Deep breath in… and out. Tiny reset? 🌿",
  "You’ve been focused a while — stretch those shoulders. 💆‍♀️",
  "Blink 20× and gaze 20 ft away. 👀",
  "Sip some water, relax 💧",
  "Roll your neck gently, then smile. 🙂"
];

const themeToQuery = {
  calm: "pastel+calm",
  nature: "forest+green+nature",
  sunset: "sunset+sky+warm"
};

// ---------- Storage helpers ----------
function getPrefs() {
  return new Promise(res => chrome.storage.local.get(DEFAULTS, res));
}
function setPrefs(p) {
  return new Promise(res => chrome.storage.local.set(p, res));
}
const todayKey = () => new Date().toISOString().slice(0, 10);

// ---------- Tabs/helpers ----------
function isHttpUrl(u) { return /^https?:\/\//i.test(u || ""); }

async function findOrCreateEligibleTab() {
  // 1) active http(s) tab
  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && isHttpUrl(tab.url)) return tab;

  // 2) any http(s) tab
  const all = await chrome.tabs.query({});
  const httpTab = all.find(t => isHttpUrl(t.url));
  if (httpTab) return httpTab;

  // 3) open a safe page and wait for load
  const created = await chrome.tabs.create({ url: "https://en.wikipedia.org/wiki/Special:Random" });
  await new Promise(resolve => {
    const onUpd = (tabId, info) => {
      if (tabId === created.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(onUpd);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(onUpd);
  });
  const [fresh] = await chrome.tabs.query({ id: created.id });
  return fresh;
}

// ---- Handshake: ping → (inject if needed) → ping again ----
async function pingTab(tabId, timeoutMs = 400) {
  return new Promise(resolve => {
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(false); } }, timeoutMs);
    try {
      chrome.tabs.sendMessage(tabId, { type: "SBR_PING" }, (resp) => {
        // swallow runtime errors for restricted pages
        void chrome.runtime.lastError;
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(!!(resp && resp.ok));
        }
      });
    } catch {
      if (!done) { done = true; clearTimeout(timer); resolve(false); }
    }
  });
}

async function ensureOverlayReady(tabId) {
  // already ready?
  if (await pingTab(tabId)) return true;

  // Try manual injection (works on most http(s) pages; not needed if content_scripts already ran)
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["overlay.js"] });
    await chrome.scripting.insertCSS({ target: { tabId }, files: ["styles.css"] });
  } catch {
    // likely a restricted page (Chrome Web Store, chrome://, etc.)
    return false;
  }

  // wait a tick, then ping again
  await new Promise(r => setTimeout(r, 120));
  return await pingTab(tabId);
}

// ---------- Quiet hours ----------
function withinQuietHours(d, start, end) {
  const h = d.getHours();
  if (start === end) return false;
  return start < end ? (h >= start && h < end) : (h >= start || h < end);
}

// ---------- Alarms ----------
async function scheduleRepeating() {
  const { minutesBetween, enabled } = await getPrefs();
  await chrome.alarms.clear(ALARM);
  if (enabled) chrome.alarms.create(ALARM, { periodInMinutes: Number(minutesBetween) });
}

chrome.runtime.onInstalled.addListener(scheduleRepeating);
chrome.runtime.onStartup.addListener(scheduleRepeating);
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local") await scheduleRepeating();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM) return;
  const prefs = await getPrefs();
  if (withinQuietHours(new Date(), prefs.quietStartHour, prefs.quietEndHour)) return;
  const show = () => prepareAndShowOverlay(prefs);
  if (prefs.pauseIdle && chrome.idle?.queryState) {
    chrome.idle.queryState(60, s => s === "active" ? show() : null);
  } else {
    show();
  }
});

// ---------- Background image (no API key) ----------
async function getDailyBackgroundUrl(theme) {
  const query = themeToQuery[theme] || themeToQuery.calm;
  const key = `sbrDailyBg_${todayKey()}_${theme}`;
  const cached = await new Promise(res => chrome.storage.local.get({ [key]: null }, v => res(v[key])));
  if (cached) return cached;
  const url = `https://source.unsplash.com/1600x900/?${encodeURIComponent(query)}`;
  await setPrefs({ [key]: url });
  return url;
}

// ---------- HF text generation (reads key from storage) ----------
async function getAICoachLine() {
  const { apiKey } = await getPrefs();
  const model = AI.hf.model;

  if (!apiKey) return pickLocal();

  try {
    const url = `https://api-inference.huggingface.co/models/${encodeURIComponent(model || "")}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        inputs: "You are a gentle mindfulness coach. In under 18 words, write a kind break nudge with one emoji. Avoid quotes.",
        parameters: { max_new_tokens: 32, temperature: 0.7 }
      })
    });

    // Some HF models stream or return arrays; normalize
    const json = await resp.json().catch(() => ({}));
    const text = Array.isArray(json) ? json[0]?.generated_text : (json?.generated_text || "");
    const line = (text || "").split("\n")[0].trim();
    return line || pickLocal();
  } catch {
    return pickLocal();
  }

  function pickLocal() {
    return LOCAL_LINES[Math.floor(Math.random() * LOCAL_LINES.length)];
  }
}

// ---------- Prepare + show overlay ----------
async function prepareAndShowOverlay(prefsFromCaller) {
  // Always re-read fresh prefs (may have changed since alarm fired)
  const prefs = await getPrefs();

  const [aiLine, bgUrl] = await Promise.allSettled([
    getAICoachLine(),
    getDailyBackgroundUrl(prefs.theme)
  ]);

  const line = aiLine.status === "fulfilled" ? aiLine.value : null;
  const bg   = bgUrl.status === "fulfilled" ? bgUrl.value : null;

  const tab = await findOrCreateEligibleTab();
  if (!tab?.id) return;

  // ensure the content script is live before messaging
  if (!(await ensureOverlayReady(tab.id))) return;

  chrome.tabs.sendMessage(
    tab.id,
    { type: "SHOW_OVERLAY", prefs, aiLine: line, bgUrl: bg },
    () => void chrome.runtime.lastError
  );
}

// ---------- Runtime messages from popup or overlay ----------
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || !msg.type) return;

  if (msg.type === "TEST") {
    getPrefs().then(prepareAndShowOverlay);
  }

  if (msg.type === "SNOOZE") {
    const m = Number(msg.minutes || 5);
    chrome.alarms.clear(ALARM).then(() => chrome.alarms.create(ALARM, { delayInMinutes: m }));
  }

  // Optional: overlay can send DONE; no-op here but reserved for analytics
  if (msg.type === "DONE") {
    // You could track completions via chrome.storage or analytics here
  }
});
