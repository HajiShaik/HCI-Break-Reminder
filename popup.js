const DEFAULTS = { minutesBetween:25, enabled:true, pauseIdle:true, stretchSeconds:20, theme:"calm", apiKey:"" };

function load(){
  chrome.storage.local.get(DEFAULTS, p => {
    minutesBetween.value = p.minutesBetween;
    stretchSeconds.value = p.stretchSeconds;
    enabled.checked = p.enabled;
    pauseIdle.checked = p.pauseIdle;
    theme.value = p.theme;
    apiKey.value = p.apiKey || "";
  });
}

document.getElementById("save").onclick = () => {
  chrome.storage.local.set({
    minutesBetween:+minutesBetween.value,
    stretchSeconds:+stretchSeconds.value,
    enabled:enabled.checked,
    pauseIdle:pauseIdle.checked,
    theme:theme.value,
    apiKey: apiKey.value.trim()
  }, () => window.close());
};

document.getElementById("test").onclick = () => { chrome.runtime.sendMessage({type:"TEST"}); window.close(); };
load();
