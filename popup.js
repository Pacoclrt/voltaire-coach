const ids = ["provider", "groqKey", "geminiKey"];
const $ = id => document.getElementById(id);
const status = (txt, ok) => { $("status").textContent = txt; $("status").className = ok ? "ok" : "ko"; };

chrome.storage.sync.get(ids).then(v => ids.forEach(k => { if (v[k]) $(k).value = v[k]; }));

$("save").onclick = async () => {
  await chrome.storage.sync.set(Object.fromEntries(ids.map(k => [k, $(k).value.trim()])));
  status("Enregistré ✓", true);
};

$("test").onclick = async () => {
  const key = $("groqKey").value.trim();
  if (!key) return status("Colle d'abord ta clé Groq.", false);
  status("Test en cours…", true);
  const r = await chrome.runtime.sendMessage({ type: "vc-test-key", key });
  if (r?.ok) {
    await chrome.storage.sync.set({ groqKey: key });
    status(`✓ Clé valide, réponse en ${(r.ms / 1000).toFixed(1)} s (enregistrée)`, true);
  } else status(`✗ ${r?.error || "échec"}`, false);
};

$("clear").onclick = async () => {
  await chrome.storage.local.remove(["vcCache", "vcCache2", "vcCache3", "vcCache4", "vcCache5", "vcCache6", "vcCache7", "vcCache8", "vcCache9", "vcCache10", "vcCache11", "vcCache12"]);
  status("Cache vidé ✓ (recharge l'extension pour l'appliquer partout)", true);
};
