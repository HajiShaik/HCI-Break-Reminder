// Loaded once per tab by content_scripts (CSP-safe; idempotent)
(() => {
    const S = (globalThis.__SBR__ = globalThis.__SBR__ || {});
    if (S.installed) return;
    S.installed = true;
  
    // Respond to readiness checks from background
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg && msg.type === "SBR_PING") {
        sendResponse({ ok: true }); // tell background we are loaded
        return; // no async
      }
    });
  
    const FALLBACK_LINES = [
      "Tiny reset? One slow breath. 🌿",
      "Shoulders down, neck gentle stretch. 💆‍♀️",
      "Blink 20× and soften your gaze. 👀"
    ];
  
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === "SHOW_OVERLAY") showOverlay(msg.prefs || {}, msg.aiLine, msg.bgUrl);
    });
  
    function showOverlay(prefs, aiLine, bgUrl) {
      if (document.getElementById("sbr-overlay")) return;
  
      const line = (aiLine && typeof aiLine === "string")
        ? aiLine
        : FALLBACK_LINES[Math.floor(Math.random() * FALLBACK_LINES.length)];
      const stretch = Number(prefs.stretchSeconds || 20);
  
      const o = document.createElement("div");
      o.id = "sbr-overlay";
      o.innerHTML = `
        <div id="sbr-card" role="dialog" aria-modal="true" aria-labelledby="sbr-title">
          <div id="sbr-bg"></div>
          <h3 id="sbr-title">Smart Break Reminder</h3>
          <p id="sbr-msg">${escapeHTML(line)}</p>
          <div id="sbr-actions">
            <button id="sbr-start" class="sbr-btn sbr-primary">Start ${stretch}s</button>
            <button id="sbr-snooze" class="sbr-btn sbr-secondary">Snooze 5m</button>
          </div>
          <div id="sbr-count" aria-live="polite" style="display:none"></div>
        </div>
      `;
      document.body.appendChild(o);
  
      if (bgUrl) o.querySelector("#sbr-bg").style.backgroundImage = `url("${bgUrl}")`;
  
      const start = o.querySelector("#sbr-start");
      const snooze = o.querySelector("#sbr-snooze");
      const cnt = o.querySelector("#sbr-count");
  
      start.onclick = () => {
        start.disabled = snooze.disabled = true;
        o.querySelector("#sbr-actions").style.display = "none";
        cnt.style.display = "block";
        let left = stretch;
        cnt.textContent = `Stretching… ${left}s`;
        const t = setInterval(() => {
          left--;
          cnt.textContent = `Stretching… ${left}s`;
          if (left <= 0) {
            clearInterval(t);
            chrome.runtime.sendMessage({ type: "DONE" });
            o.remove();
          }
        }, 1000);
      };
  
      snooze.onclick = () => {
        chrome.runtime.sendMessage({ type: "SNOOZE", minutes: 5 });
        o.remove();
      };
  
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") o.remove(); }, { once: true });
    }
  
    function escapeHTML(s){
      return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
  })();
  