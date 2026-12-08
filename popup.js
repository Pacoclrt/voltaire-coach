const ids = ["provider", "groqKey", "geminiKey"];
chrome.storage.sync.get(ids).then(v => ids.forEach(k => { if (v[k]) document.getElementById(k).value = v[k]; }));
document.getElementById("save").onclick = async () => {
  const data = Object.fromEntries(ids.map(k => [k, document.getElementById(k).value.trim()]));
  await chrome.storage.sync.set(data);
  document.getElementById("ok").textContent = "Enregistré ✓";
};
