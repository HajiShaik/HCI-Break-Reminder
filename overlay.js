// overlay.js
(() => {
  let root;
  function createOverlay() {
    if (root) return root;
    root = document.createElement("div");
    root.id = "sbr-overlay";

    root.innerHTML = `
      <div class="sbr-card" role="dialog" aria-live="assertive">
        <div class="sbr-title">Break Time</div>
        <div class="sbr-text" id="sbr-text"></div>
        <div class="sbr-actions">
          <button id="sbr-start">Start</button>
          <button id="sbr-dismiss" class="ghost">Dismiss</button>
        </div>
        <div class="sbr-progress" id="sbr-progress" hidden>
          <div class="sbr-bar" id="sbr-bar"></div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    root.querySelector("#sbr-dismiss").addEventListener("click", () => {
      root.remove();
      root = null;
    });

    root.querySelector("#sbr-start").addEventListener("click", () => {
      const total = Number(root.dataset.seconds || 20);
      const bar = root.querySelector("#sbr-bar");
      const prog = root.querySelector("#sbr-progress");
      prog.hidden = false;

      let elapsed = 0;
      const tick = 100;
      const timer = setInterval(() => {
        elapsed += tick / 1000;
        const pct = Math.min(100, Math.round((elapsed / total) * 100));
        bar.style.width = pct + "%";
        if (elapsed >= total) {
          clearInterval(timer);
          setTimeout(() => { root?.remove(); root = null; }, 600);
        }
      }, tick);
    });

    return root;
  }

  window.addEventListener("SBR_SHOW", (ev) => {
    const { message, seconds } = ev.detail || {};
    const mount = createOverlay();
    mount.dataset.seconds = String(seconds || 20);
    mount.querySelector("#sbr-text").textContent = message || "Time for a quick reset.";
  });
})();
