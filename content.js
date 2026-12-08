// Voltaire Coach — content script : extrait chaque question, précharge la réponse, l'affiche au clic.
(() => {
  if (window.__voltaireCoach) return;
  window.__voltaireCoach = true;

  // ---------- Extraction ----------
  const NOISE = /^[\s☰×✕✖⋮•·\-–—\/\d★⭐]*$/; // icônes, compteurs « 0 / 5 »…
  const END_EXO = /^(valider|coup de pouce|il n['’]y a pas de faute|aucune faute|je ne sais pas|suivant|continuer)$/i;
  const NO_FAULT_BTN = /^(il n['’]y a pas de faute|aucune faute)$/i;

  function visibleLines() {
    // Le panneau est attaché à <html> (hors <body>) : il n'est jamais inclus ici.
    const raw = (document.body?.innerText || "").split("\n").map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    const out = [];
    for (const l of raw) if (out[out.length - 1] !== l) out.push(l); // le site double les étiquettes glissables
    return out;
  }

  // Détecte le type d'exercice à partir de l'en-tête, de la consigne et des boutons présents.
  function detectKind(type, consigne, lines) {
    const t = `${type} ${consigne}`;
    if (lines.some(l => NO_FAULT_BTN.test(l)) || /faute|erreur|incorrect|fautif/i.test(t)) return "faute";
    if (/d[ée]poser|glisser/i.test(t)) return "glisser";
    if (/trouv|cliqu|rep[ée]r|identifi|s[ée]lectionn|souligne|surligne/i.test(t)) return "trouver";
    if (/\bclass|\brange|\bassoci|\bregroup|\brelie/i.test(t)) return "glisser";
    if (/compl[èe]t|[ée]cri|saisi|conjugu|accord/i.test(t)) return "completer";
    return "autre";
  }

  // Les phrases cliquables sont souvent découpées en un mot par élément : on les recolle.
  function joinWords(lines) {
    const short = lines.filter(l => l.split(" ").length <= 2).length;
    if (lines.length < 4 || short / lines.length < 0.6) return lines.join("\n");
    return lines.join(" ")
      .replace(/\s+([,.…)\]])/g, "$1")
      .replace(/([(\[])\s+/g, "$1")
      .replace(/(\b\w+['’])\s+/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extract() {
    const lines = visibleLines();
    const iEnd = lines.findIndex(l => END_EXO.test(l));
    const exo = lines.slice(0, iEnd >= 0 ? iEnd : lines.length).filter(l => !NOISE.test(l));

    const iCdp = lines.findIndex(l => /^coup de pouce$/i.test(l));
    const iVoir = lines.findIndex((l, i) => i > iCdp && /^voir (plus|moins)$/i.test(l));
    const coupDePouce = iCdp < 0 ? "" :
      lines.slice(iCdp + 1, iVoir > iCdp ? iVoir : iCdp + 25).filter(l => !NOISE.test(l)).join("\n");

    const type = exo[0] || "";
    const consigne = exo[1] || "";
    const kind = detectKind(type, consigne, lines);
    const body = exo.slice(2);
    const contenu = kind === "faute" || kind === "trouver" ? joinWords(body) : body.join("\n");

    return {
      type, consigne, kind, contenu, coupDePouce,
      boutonPasDeFaute: lines.some(l => NO_FAULT_BTN.test(l)),
      brut: lines.join("\n").slice(0, 4000),
      signature: [type, consigne, contenu].join("|")
    };
  }

  // ---------- Interface (Shadow DOM pour ne pas casser le site) ----------
  const host = document.createElement("div");
  host.id = "voltaire-coach-host";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    .fab { position: fixed; right: 20px; bottom: 90px; z-index: 2147483647; width: 52px; height: 52px; border-radius: 50%;
      border: none; background: #facc15; color: #1e293b; font-size: 24px; cursor: pointer;
      box-shadow: 0 6px 20px rgba(0,0,0,.25); transition: transform .15s; }
    .fab:hover { transform: scale(1.08); }
    .panel { position: fixed; right: 20px; bottom: 152px; z-index: 2147483647; width: 360px; max-width: calc(100vw - 32px);
      max-height: 70vh; display: none; flex-direction: column; background: #fff; color: #1e293b; border-radius: 14px;
      box-shadow: 0 12px 40px rgba(0,0,0,.25); overflow: hidden; font-size: 14px; line-height: 1.45; }
    .panel.open { display: flex; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; background: #1e293b; color: #fff; }
    header b { font-size: 15px; }
    header button { background: none; border: none; color: #fff; font-size: 18px; cursor: pointer; }
    .ex { padding: 10px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 12.5px; color: #475569; }
    .ex .c { color: #1e293b; font-weight: 600; }
    .ex summary { cursor: pointer; margin-top: 4px; }
    .ex pre { white-space: pre-wrap; margin: 4px 0 0; font-family: inherit; max-height: 120px; overflow: auto; }
    .btns { display: flex; gap: 8px; padding: 12px 14px 4px; }
    .btns button { flex: 1; padding: 10px 6px; border-radius: 10px; border: 2px solid; cursor: pointer; font-size: 14px; font-weight: 700; }
    .btns .ans { background: #dcfce7; border-color: #22c55e; color: #14532d; }
    .btns button:disabled { opacity: .45; cursor: not-allowed; }
    .out { padding: 0 14px 14px; overflow: auto; }
    .card { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: #fefce8; border-left: 4px solid #facc15; }
    .card.answer { background: #f0fdf4; border-left-color: #22c55e; }
    .card h4 { margin: 0 0 4px; font-size: 11.5px; text-transform: uppercase; letter-spacing: .05em; color: #64748b; }
    .card ul { margin: 4px 0; padding-left: 18px; }
    .card p { margin: 4px 0; }
    .msg { margin-top: 10px; color: #64748b; font-size: 13px; }
    .err { color: #b91c1c; }
    .empty { padding: 16px 14px; color: #64748b; }
    .key { margin: 10px 14px 0; padding: 10px; border-radius: 10px; background: #eff6ff; font-size: 12.5px; color: #1e3a8a; }
    .key div { display: flex; gap: 6px; margin-top: 6px; }
    .key input { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid #93c5fd; border-radius: 7px; font-size: 12.5px; }
    .key button { padding: 6px 10px; border: none; border-radius: 7px; background: #2563eb; color: #fff; font-weight: 700; cursor: pointer; }
    .key a { color: #1d4ed8; }
  </style>
  <button class="fab" title="Voltaire Coach (Alt+H)">💡</button>
  <div class="panel" role="dialog" aria-label="Voltaire Coach">
    <header><b>💡 Voltaire Coach</b><button class="x" title="Fermer">✕</button></header>
    <div class="body"></div>
  </div>`;

  const fab = root.querySelector(".fab");
  const panel = root.querySelector(".panel");
  const body = root.querySelector(".body");
  root.querySelector(".x").onclick = () => panel.classList.remove("open");
  fab.onclick = () => { panel.classList.toggle("open"); if (panel.classList.contains("open")) render(); };

  const KIND_LABEL = {
    faute: "Trouver la faute", glisser: "Cliquer / Déposer", trouver: "Trouver les mots",
    completer: "Compléter", autre: "Exercice"
  };

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function md(s) {
    const html = [];
    let inList = false;
    for (const line of esc(s).split("\n")) {
      const t = line.trim().replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\s)\*(.+?)\*/g, "$1<i>$2</i>");
      if (/^[-*•]\s+/.test(t)) {
        if (!inList) { html.push("<ul>"); inList = true; }
        html.push(`<li>${t.replace(/^[-*•]\s+/, "")}</li>`);
      } else {
        if (inList) { html.push("</ul>"); inList = false; }
        if (t) html.push(`<p>${t.replace(/^#+\s*/, "")}</p>`);
      }
    }
    if (inList) html.push("</ul>");
    return html.join("");
  }

  // Clé Groq : si absente, on propose de la coller directement dans le menu.
  let hasKey = true;
  const refreshKey = () => chrome.storage?.sync?.get("groqKey").then(v => {
    const k = !!v?.groqKey;
    if (k !== hasKey) { hasKey = k; if (panel.classList.contains("open")) render(); }
  }).catch(() => {});
  refreshKey();
  chrome.storage?.onChanged?.addListener(refreshKey);

  function keyBox() {
    if (hasKey) return "";
    return `<div class="key">⚡ Pour des réponses instantanées, colle ta clé <b>Groq</b> gratuite
      (<a href="https://console.groq.com/keys" target="_blank">console.groq.com/keys</a>) :
      <div><input type="password" placeholder="gsk_…" autocomplete="off"><button>OK</button></div>
      <span class="kmsg"></span></div>`;
  }

  async function saveKey() {
    const input = body.querySelector(".key input");
    const msg = body.querySelector(".kmsg");
    const key = input.value.trim();
    if (!key) return;
    msg.textContent = " Vérification…";
    const r = await chrome.runtime.sendMessage({ type: "vc-test-key", key }).catch(() => null);
    if (r?.ok) { await chrome.storage.sync.set({ groqKey: key }); hasKey = true; render(); }
    else msg.textContent = ` ✗ ${r?.error || "clé refusée"}`;
  }

  // ---------- Préchargement ----------
  // Dès qu'une nouvelle question s'affiche : 1) consigne, 2) phrase / éléments, 3) requête IA en arrière-plan.
  // Un clic sur « Réponse » affiche alors le résultat instantanément.
  const cache = new Map(); // clé → { lines:Set, status:"loading"|"ok"|"err", text, error, promise }

  // Les étiquettes d'un « Cliquer / Déposer » changent d'ordre quand on les déplace :
  // on compare donc des ensembles de lignes, pas l'ordre.
  const lineSet = ex => new Set(ex.contenu.split(/\n/).map(l => l.trim()).filter(Boolean));
  const head = ex => `${ex.type}|${ex.consigne}`;

  function findEntry(ex) {
    const set = lineSet(ex);
    for (const [k, e] of cache) {
      if (!k.startsWith(head(ex) + "|")) continue;
      // Même question (éventuellement avec du texte en plus, ex. écran de correction) → on réutilise.
      if ([...e.lines].every(l => set.has(l))) return e;
    }
    return null;
  }

  function prefetch(ex) {
    if (!ex.consigne || !ex.contenu) return null;
    const existing = findEntry(ex);
    if (existing && existing.status !== "err") return existing;
    const key = `${head(ex)}|${[...lineSet(ex)].sort().join("¦")}`;
    const entry = { lines: lineSet(ex), status: "loading", text: "", error: "" };
    entry.promise = chrome.runtime.sendMessage({ type: "vc-ask", exercise: ex, level: "answer" })
      .catch(() => ({ ok: false, error: "Extension rechargée : actualise la page (F5)." }))
      .then(res => {
        if (res?.ok) { entry.status = "ok"; entry.text = res.text; }
        else { entry.status = "err"; entry.error = res?.error || "pas de réponse"; }
        if (panel.classList.contains("open")) render();
        return entry;
      });
    cache.set(key, entry);
    while (cache.size > 30) cache.delete(cache.keys().next().value);
    return entry;
  }

  // Réponse affichée pour quelle question (on la masque à chaque nouvelle question).
  let shownFor = null;

  function render() {
    const ex = extract();
    if (!ex.consigne) {
      body.innerHTML = `<div class="empty">Ouvre un exercice pour obtenir de l'aide.</div>`;
      return;
    }
    const entry = findEntry(ex);
    const shown = entry && shownFor === entry;

    let out = "";
    if (shown && entry.status === "ok") out = `<div class="card answer"><h4>Réponse et règle</h4>${md(entry.text)}</div>`;
    else if (shown && entry.status === "loading") out = `<div class="msg">⏳ Presque prêt…${hasKey ? "" : " (sans clé Groq, jusqu’à ~45 s)"}</div>`;
    else if (shown && entry.status === "err") out = `<div class="msg err">Erreur : ${esc(entry.error)}</div>`;

    const ready = entry?.status === "ok" ? " ⚡" : "";
    body.innerHTML = `
      ${keyBox()}
      <div class="ex">
        <div>${esc(KIND_LABEL[ex.kind])} · ${esc(ex.type)}</div>
        <div class="c">${esc(ex.consigne)}</div>
        <details><summary>Texte extrait</summary><pre>${esc(ex.contenu || "(rien d'autre détecté)")}</pre></details>
      </div>
      <div class="btns">
        <button class="ans" ${shown && entry.status !== "err" ? "disabled" : ""}>${shown && entry.status === "err" ? "🔄 Réessayer" : "✅ Réponse" + ready}</button>
      </div>
      <div class="out">${out}</div>`;

    const kb = body.querySelector(".key button");
    if (kb) { kb.onclick = saveKey; body.querySelector(".key input").onkeydown = e => { if (e.key === "Enter") saveKey(); }; }
    body.querySelector(".ans").onclick = () => {
      const cur = extract();
      shownFor = prefetch(cur); // instantané si déjà chargé, sinon lance / relance la requête
      render();
    };
  }

  // À chaque changement de page : précharge la question affichée, et rafraîchit le menu s'il est ouvert.
  let timer, lastSig = null;
  function onPageChange() {
    const ex = extract();
    if (ex.signature === lastSig) return;
    lastSig = ex.signature;
    prefetch(ex);
    if (panel.classList.contains("open")) render();
  }
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(onPageChange, 500); // attend que la question soit entièrement affichée
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  setTimeout(onPageChange, 800);

  // Alt+H : ouvrir / fermer
  document.addEventListener("keydown", e => {
    if (e.altKey && e.code === "KeyH") { e.preventDefault(); fab.click(); }
  });

  window.__voltaireCoachExtract = extract; // pour déboguer dans la console
})();
