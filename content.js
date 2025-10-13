// Injects a simple overlay UI onto the current page.
(function showOverlay() {
  if (document.getElementById("sbr-overlay")) return; // avoid duplicates

  const overlay = document.createElement("div");
  overlay.id = "sbr-overlay";
  overlay.innerHTML = `
    <div id="sbr-card" role="dialog" aria-modal="true" aria-labelledby="sbr-title">
      <h3 id="sbr-title" style="margin:0 0 6px">⏰ Time for a break!</h3>
      <p id="sbr-tip" style="margin:0 0 10px; opacity:.75">Look 20ft away for 20s or stretch.</p>
      <div style="display:flex; gap:8px; justify-content:center">
        <button id="sbr-done" class="sbr-btn sbr-primary">Done</button>
        <button id="sbr-snooze" class="sbr-btn sbr-secondary">Snooze 5 min</button>
      </div>
    </div>
  `;

  const style = document.createElement("style");
  style.textContent = `
    #sbr-overlay {
      position: fixed; inset: 0; display: grid; place-items: center;
      background: rgba(0,0,0,.4); z-index: 2147483647; font-family: system-ui, sans-serif;
    }
    #sbr-card {
      width: min(420px, 92vw); background: #fff; border-radius: 16px; padding: 18px 20px;
      box-shadow: 0 10px 30px rgba(0,0,0,.25); text-align: center;
    }
    .sbr-btn { border: 0; padding: 8px 12px; border-radius: 10px; cursor: pointer; font-weight: 600; }
    .sbr-primary { background: #1a73e8; color: #fff; }
    .sbr-secondary { background: #eee; }
  `;
  document.head.appendChild(style);
  document.body.appendChild(overlay);

  function close() { overlay.remove(); }

  document.getElementById("sbr-done").onclick = close;
  document.getElementById("sbr-snooze").onclick = () => {
    chrome.runtime.sendMessage({ type: "SNOOZE", minutes: 5 });
    close();
  };

  // allow Escape to close
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); }, { once: true });
})();
