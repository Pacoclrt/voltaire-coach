// Voltaire Coach — content script : extrait chaque question et affiche la réponse expliquée dès qu'elle est prête.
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

  // ---------- Interface (Shadow DOM : aucun conflit avec le site) ----------
  const host = document.createElement("div");
  host.id = "voltaire-coach-host";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
  <style>
    :host { all: initial; }
    .vc {
      --bg: #ffffff; --bg2: #f6f7f9; --fg: #0f172a; --mut: #64748b; --line: #e5e7eb;
      --acc: #facc15; --acc-fg: #1f2937; --ok: #16a34a; --ok-bg: #f0fdf4; --ok-line: #bbf7d0;
      --act-bg: #ecfdf5; --err: #dc2626; --blue: #2563eb; --blue-bg: #eff6ff;
      --shadow: 0 18px 50px -12px rgba(15,23,42,.35), 0 4px 12px rgba(15,23,42,.08);
      font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--fg);
    }
    @media (prefers-color-scheme: dark) {
      .vc { --bg: #111827; --bg2: #1f2937; --fg: #f1f5f9; --mut: #94a3b8; --line: #334155;
        --ok-bg: #052e1a; --ok-line: #166534; --act-bg: #064e3b; --blue-bg: #172554;
        --shadow: 0 18px 50px -12px rgba(0,0,0,.7); }
    }
    * { box-sizing: border-box; }
    button { font: inherit; }

    /* Bulle */
    .fab { position: fixed; right: 20px; bottom: 90px; z-index: 2147483647; width: 52px; height: 52px; border-radius: 50%;
      border: none; background: var(--acc); color: var(--acc-fg); font-size: 23px; cursor: pointer; display: grid; place-items: center;
      box-shadow: 0 8px 24px rgba(0,0,0,.25); transition: transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s; }
    .fab:hover { transform: translateY(-2px) scale(1.05); }
    .fab:active { transform: scale(.95); }
    .fab .ring { position: absolute; inset: -4px; border-radius: 50%; border: 3px solid transparent; pointer-events: none; }
    .fab[data-s="loading"] .ring { border-top-color: var(--blue); border-right-color: var(--blue); animation: spin .8s linear infinite; }
    .fab .dot { position: absolute; top: 1px; right: 1px; width: 13px; height: 13px; border-radius: 50%; border: 2px solid #fff;
      transform: scale(0); transition: transform .2s cubic-bezier(.3,1.6,.5,1); }
    .fab[data-s="ready"] .dot { background: var(--ok); transform: scale(1); }
    .fab[data-s="error"] .dot { background: var(--err); transform: scale(1); }

    /* Panneau */
    .panel { position: fixed; right: 20px; bottom: 152px; z-index: 2147483647; width: 370px; max-width: calc(100vw - 24px);
      max-height: min(72vh, 620px); display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line);
      border-radius: 16px; box-shadow: var(--shadow); overflow: hidden;
      opacity: 0; transform: translateY(10px) scale(.97); transform-origin: bottom right; pointer-events: none; visibility: hidden;
      transition: opacity .18s ease, transform .22s cubic-bezier(.2,.8,.2,1), visibility 0s linear .22s; }
    .panel.open { opacity: 1; transform: none; pointer-events: auto; visibility: visible; transition-delay: 0s; }
    header { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 14px; border-bottom: 1px solid var(--line);
      cursor: grab; user-select: none; touch-action: none; }
    header.drag { cursor: grabbing; }
    header .t { font-weight: 700; font-size: 14.5px; flex: 1; white-space: nowrap; }
    .chip { font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; background: var(--bg2); color: var(--mut);
      display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
    .chip::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .chip[data-s="loading"] { color: var(--blue); } .chip[data-s="loading"]::before { animation: pulse 1s ease-in-out infinite; }
    .chip[data-s="ready"] { color: var(--ok); }
    .chip[data-s="error"] { color: var(--err); }
    .icon { width: 28px; height: 28px; border-radius: 8px; border: none; background: transparent; color: var(--mut); cursor: pointer;
      display: grid; place-items: center; font-size: 15px; }
    .icon:hover { background: var(--bg2); color: var(--fg); }

    .scroll { overflow: auto; overscroll-behavior: contain; padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 10px; }
    .q { background: var(--bg2); border-radius: 12px; padding: 10px 12px; }
    .pill { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: .03em; text-transform: uppercase; color: var(--mut); }
    .consigne { font-weight: 650; margin-top: 2px; }
    .lbl { display: block; margin-top: 8px; font-size: 11px; font-weight: 700; letter-spacing: .03em; text-transform: uppercase; color: var(--mut); }
    .phrase { margin-top: 2px; font-size: 13.5px; white-space: pre-wrap; max-height: 9em; overflow: auto; }

    .ans { border-radius: 12px; overflow: hidden; border: 1px solid var(--ok-line); background: var(--ok-bg); animation: rise .25s cubic-bezier(.2,.8,.2,1); }
    .ans[hidden] { display: none; }
    .act { background: var(--act-bg); padding: 10px 12px; font-weight: 700; font-size: 15px; border-bottom: 1px solid var(--ok-line); }
    .act:empty { display: none; }
    .exp { padding: 8px 12px 10px; }
    .exp p { margin: 4px 0; } .exp ul { margin: 4px 0; padding-left: 18px; }
    .exp .why b:first-child { color: var(--ok); }
    .wait { display: flex; align-items: center; gap: 8px; padding: 12px; border-radius: 12px; background: var(--ok-bg);
      border: 1px solid var(--ok-line); color: var(--ok); font-weight: 600; font-size: 13px; }
    .wait[hidden] { display: none; }
    .wait .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--ok-line); border-top-color: var(--ok); animation: spin .7s linear infinite; }

    .err { color: var(--err); font-size: 13px; }
    .err[hidden], .key[hidden] { display: none; }
    .err button { margin-left: 6px; border: 1px solid currentColor; background: transparent; color: inherit; border-radius: 7px; padding: 2px 8px; cursor: pointer; }
    .empty { color: var(--mut); text-align: center; padding: 18px 8px; }
    .key { padding: 9px 14px 10px; border-top: 1px solid var(--line); font-size: 12px; color: var(--mut); }
    .key .row { display: flex; gap: 6px; margin-top: 5px; }
    .key input { flex: 1; min-width: 0; padding: 6px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg2); color: var(--fg); font: inherit; }
    .key input:focus { outline: 2px solid var(--blue); outline-offset: -1px; }
    .key button { padding: 6px 11px; border: none; border-radius: 8px; background: var(--blue); color: #fff; font-weight: 700; cursor: pointer; }
    .key a { color: var(--blue); text-decoration: none; font-weight: 600; } .key a:hover { text-decoration: underline; }
    .key .top { display: flex; justify-content: space-between; gap: 8px; }
    .kmsg.ok { color: var(--ok); } .kmsg.ko { color: var(--err); }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pulse { 50% { opacity: .3; } }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; transition: none !important; } }
  </style>
  <div class="vc">
    <button class="fab" data-s="idle" title="Voltaire Coach (Alt+H)" aria-label="Ouvrir Voltaire Coach"><span class="ring"></span>💡<span class="dot"></span></button>
    <section class="panel" role="dialog" aria-label="Voltaire Coach">
      <header>
        <span class="t">💡 Voltaire Coach</span>
        <span class="chip" data-s="idle">En attente</span>
        <button class="icon x" title="Fermer (Échap)" aria-label="Fermer">✕</button>
      </header>
      <div class="scroll">
        <div class="empty" hidden>Ouvre un exercice : la réponse se prépare toute seule.</div>
        <div class="q" hidden>
          <span class="pill"></span>
          <div class="consigne"></div>
          <span class="lbl">Texte extrait</span>
          <div class="phrase"></div>
        </div>
        <div class="wait" hidden><span class="spin"></span> Analyse de la question…</div>
        <div class="ans" hidden><div class="act"></div><div class="exp"></div></div>
        <div class="err" hidden><span></span><button>Réessayer</button></div>
      </div>
      <div class="key">
        <div class="top"><span>🔑 Clé API Groq <span class="kmsg"></span></span>
          <a href="https://console.groq.com/keys" target="_blank" rel="noopener">Obtenir une clé gratuite ↗</a></div>
        <div class="row"><input type="password" placeholder="gsk_…" autocomplete="off" spellcheck="false"><button>OK</button></div>
      </div>
    </section>
  </div>`;

  const $ = sel => root.querySelector(sel);
  const ui = {
    fab: $(".fab"), panel: $(".panel"), header: $("header"), chip: $(".chip"), key: $(".key"), keyInput: $(".key input"),
    keyBtn: $(".key button"), kmsg: $(".kmsg"), empty: $(".empty"), q: $(".q"), pill: $(".pill"), consigne: $(".consigne"),
    phrase: $(".phrase"), wait: $(".wait"), ans: $(".ans"), act: $(".act"), exp: $(".exp"), err: $(".err"), errMsg: $(".err span"),
    errBtn: $(".err button")
  };

  // Petits utilitaires DOM : on ne touche au DOM que si la valeur change (pas de re-rendu complet).
  const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const setHidden = (el, v) => { if (el.hidden !== v) el.hidden = v; };
  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };

  const KIND_LABEL = {
    faute: "Trouver la faute", glisser: "Cliquer / Déposer", trouver: "Trouver les mots",
    completer: "Compléter", autre: "Exercice"
  };

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const inline = t => t.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*]+?)\*/g, "$1<i>$2</i>");

  // Sépare la ligne d'action (« 👉 Clique sur… ») de l'explication, et met l'astuce en valeur.
  function formatAnswer(text) {
    const lines = esc(text).split("\n").map(l => l.trim());
    let action = "";
    const i = lines.findIndex(l => /👉|^\*\*.*(clique|mots à cliquer|réponse|classement)/i.test(l));
    if (i >= 0 && i < 3) action = inline(lines.splice(i, 1)[0].replace(/^[-*]\s+/, ""));
    const html = [];
    let inList = false;
    for (const l of lines) {
      if (/^[-*•]\s+/.test(l)) {
        if (!inList) { html.push("<ul>"); inList = true; }
        html.push(`<li>${inline(l.replace(/^[-*•]\s+/, ""))}</li>`);
        continue;
      }
      if (inList) { html.push("</ul>"); inList = false; }
      if (!l) continue;
      const t = inline(l.replace(/^#+\s*/, ""));
      if (/^(<b>)?\s*(astuce|moyen mnémotechnique)/i.test(t)) continue; // pas d'astuce : réponse + pourquoi uniquement
      html.push(/^(<b>)?\s*pourquoi/i.test(t) ? `<p class="why">${t}</p>` : `<p>${t}</p>`);
    }
    if (inList) html.push("</ul>");
    return { action, html: html.join("") };
  }

  // ---------- Préchargement ----------
  // Nouvelle question → 1) consigne, 2) texte, 3) requête IA en arrière-plan, puis affichage dès que prête.
  const cache = new Map(); // clé → { lines:Set, status, text, error }
  const lineSet = ex => new Set(ex.contenu.split("\n").map(l => l.trim()).filter(Boolean));
  const head = ex => `${ex.type}|${ex.consigne}`;
  const keyOf = ex => `${head(ex)}|${[...lineSet(ex)].sort().join("¦")}`;

  function findEntry(ex) {
    const set = lineSet(ex);
    const h = head(ex) + "|";
    for (const [k, e] of cache) {
      // Même question (déplacement d'étiquettes, écran de correction avec du texte en plus) → réutilisée.
      if (k.startsWith(h) && [...e.lines].every(l => set.has(l))) return e;
    }
    return null;
  }

  function prefetch(ex, force = false) {
    if (!ex.consigne || !ex.contenu) return null;
    const existing = findEntry(ex);
    if (existing && !(force && existing.status === "error")) return existing;
    const key = keyOf(ex);
    const entry = { lines: lineSet(ex), status: "loading", text: "", error: "" };
    cache.set(key, entry);
    while (cache.size > 30) cache.delete(cache.keys().next().value);
    chrome.runtime.sendMessage({ type: "vc-ask", exercise: ex, key })
      .catch(() => ({ ok: false, error: "Extension mise à jour : actualise la page (F5)." }))
      .then(res => {
        if (res?.ok) { entry.status = "ready"; entry.text = res.text; entry.fmt = formatAnswer(res.text); }
        else { entry.status = "error"; entry.error = res?.error || "Pas de réponse."; }
        update();
      });
    return entry;
  }

  // ---------- État affiché ----------
  let current = null;   // { ex }
  let hasKey = true;

  const STATUS = { idle: "En attente", loading: "Analyse…", ready: "Prête", error: "Erreur" };

  function update() {
    const ex = current?.ex;
    const entry = ex ? findEntry(ex) : null;
    const s = entry?.status || "idle";

    setAttr(ui.fab, "data-s", s);
    setAttr(ui.chip, "data-s", s);
    setText(ui.chip, STATUS[s]);
    if (!ui.panel.classList.contains("open")) return; // panneau fermé : seule la bulle est mise à jour

    setAttr(ui.keyInput, "placeholder", hasKey ? "✓ Clé enregistrée (coller pour la changer)" : "gsk_…");
    const noEx = !ex?.consigne;
    setHidden(ui.empty, !noEx);
    setHidden(ui.q, noEx);
    setHidden(ui.wait, noEx || s !== "loading");
    setHidden(ui.ans, noEx || s !== "ready");
    setHidden(ui.err, noEx || s !== "error");
    if (noEx) return;

    setText(ui.pill, KIND_LABEL[ex.kind]);
    setText(ui.consigne, ex.consigne);
    setText(ui.phrase, ex.contenu || "—");
    setText(ui.wait.lastChild, hasKey ? " Analyse de la question…" : " Analyse… (sans clé Groq, jusqu’à ~45 s)");

    if (s === "ready" && ui.ans.dataset.for !== entry.text) {
      ui.ans.dataset.for = entry.text;
      ui.act.innerHTML = entry.fmt.action;
      ui.exp.innerHTML = entry.fmt.html;
    }
    if (s === "error") setText(ui.errMsg, `⚠️ ${entry.error}`);
  }

  function retry() {
    if (current?.ex?.consigne) { prefetch(current.ex, true); update(); }
  }

  // ---------- Ouverture, position, raccourcis ----------
  const store = chrome.storage?.local;
  function setOpen(open, save = true) {
    ui.panel.classList.toggle("open", open);
    setAttr(ui.fab, "aria-expanded", String(open));
    if (open) update();
    if (save) store?.set({ vcOpen: open }).catch(() => {});
  }
  ui.fab.onclick = () => setOpen(!ui.panel.classList.contains("open"));
  $(".x").onclick = () => setOpen(false);
  ui.errBtn.onclick = retry;

  // Déplacement du panneau par son en-tête (position mémorisée).
  function place(pos) {
    if (!pos) return;
    const w = ui.panel.offsetWidth || 370, h = ui.panel.offsetHeight || 300;
    const x = Math.min(Math.max(8, pos.x), innerWidth - w - 8), y = Math.min(Math.max(8, pos.y), innerHeight - 60);
    Object.assign(ui.panel.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto", transformOrigin: "top left" });
    void h;
  }
  ui.header.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    const r = ui.panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    ui.header.setPointerCapture(e.pointerId);
    ui.header.classList.add("drag");
    let raf = 0, last = null;
    const move = ev => {
      last = { x: ev.clientX - dx, y: ev.clientY - dy };
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; place(last); });
    };
    const up = () => {
      ui.header.removeEventListener("pointermove", move);
      ui.header.classList.remove("drag");
      if (last) store?.set({ vcPos: last }).catch(() => {});
    };
    ui.header.addEventListener("pointermove", move);
    ui.header.addEventListener("pointerup", up, { once: true });
    ui.header.addEventListener("pointercancel", up, { once: true });
  });
  ui.header.addEventListener("dblclick", () => {
    Object.assign(ui.panel.style, { left: "", top: "", right: "", bottom: "", transformOrigin: "" });
    store?.remove("vcPos").catch(() => {});
  });

  store?.get(["vcOpen", "vcPos"]).then(v => { place(v.vcPos); if (v.vcOpen) setOpen(true, false); }).catch(() => {});

  document.addEventListener("keydown", e => {
    if (e.altKey && e.code === "KeyH") { e.preventDefault(); setOpen(!ui.panel.classList.contains("open")); }
  }, true);
  root.addEventListener("keydown", e => { if (e.key === "Escape") setOpen(false); });

  // ---------- Clé Groq ----------
  const refreshKey = () => chrome.storage?.sync?.get("groqKey").then(v => { hasKey = !!v?.groqKey; update(); }).catch(() => {});
  refreshKey();
  chrome.storage?.onChanged?.addListener((ch, area) => { if (area === "sync" && ch.groqKey) refreshKey(); });

  async function saveKey() {
    const key = ui.keyInput.value.trim();
    if (!key) return;
    ui.kmsg.className = "kmsg"; setText(ui.kmsg, "· vérification…");
    const r = await chrome.runtime.sendMessage({ type: "vc-test-key", key }).catch(() => null);
    if (r?.ok) {
      await chrome.storage.sync.set({ groqKey: key });
      hasKey = true;
      ui.keyInput.value = "";
      ui.kmsg.className = "kmsg ok"; setText(ui.kmsg, "· ✓ active");
      // Relance la question en cours avec Groq si elle avait échoué
      if (current?.ex) { const e = findEntry(current.ex); if (e?.status === "error") prefetch(current.ex, true); }
      update();
    } else { ui.kmsg.className = "kmsg ko"; setText(ui.kmsg, `· ✗ ${r?.error || "clé refusée"}`); }
  }
  ui.keyBtn.onclick = saveKey;
  ui.keyInput.addEventListener("keydown", e => { if (e.key === "Enter") saveKey(); });

  // ---------- Détection des nouvelles questions (léger) ----------
  // On attend que la page soit stable, puis on lit le texte pendant un moment creux du navigateur.
  const idle = window.requestIdleCallback || (cb => setTimeout(cb, 1));
  let timer = 0, lastSig = null;
  function scan() {
    timer = 0;
    if (document.hidden) return;
    const ex = extract();
    if (ex.signature === lastSig) return;
    lastSig = ex.signature;
    current = { ex };
    prefetch(ex);
    update();
  }
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => idle(scan, { timeout: 400 }), 350);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
  schedule();

  window.__voltaireCoachExtract = extract; // pour déboguer dans la console
})();
