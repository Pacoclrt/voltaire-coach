// Voltaire Coach — content script : extrait chaque question et affiche la réponse expliquée dès qu'elle est prête.
(() => {
  if (window.__voltaireCoach) return;
  window.__voltaireCoach = true;

  // ---------- Extraction ----------
  const NOISE = /^[\s☰×✕✖⋮•·\-–—\/\d★⭐]*$/; // icônes, compteurs « 0 / 5 »…
  // Marqueurs d'une vraie question : un bouton d'exercice ou le compteur « 1 / 5 ».
  const EXO_MARK = /^(valider|coup de pouce|il n['’]y a pas de faute)$/i;
  const PROGRESS = /^\d+\s*\/\s*\d+$/;
  // Écrans de bilan (fin de série / de niveau) : ce ne sont pas des questions.
  const BILAN = /^(\d+ nouvelles? règles? maîtrisées?|vous avez réussi ce niveau\.?|retour au menu|règles (acquises|en cours d['’]acquisition))$/i;
  const END_EXO = /^(valider|coup de pouce|il n['’]y a pas de faute|aucune faute|je ne sais pas|suivant|continuer)$/i;
  // Question terminée : « Revoir l'exercice » (bonne réponse) ou « Voir la correction » (erreur).
  const REVUE = /(^|\n)\s*(revoir l['’]exercice|voir la correction)\s*(\n|$)/i;
  const NO_FAULT_BTN = /^(il n['’]y a pas de faute|aucune faute)$/i;

  // Le site affiche chaque étiquette glissable en double : on dédoublonne, et on garde la liste des doublons
  // (ce sont les étiquettes ; les autres lignes sont les catégories).
  let doubled = new Set();
  function visibleLines() {
    // Le panneau est attaché à <html> (hors <body>) : il n'est jamais inclus ici.
    const raw = (document.body?.innerText || "").split("\n").map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    const out = [];
    doubled = new Set();
    for (const l of raw) {
      if (out[out.length - 1] === l) doubled.add(l);
      else out.push(l);
    }
    return out;
  }

  // Détecte le type d'exercice à partir de l'en-tête, de la consigne et des boutons présents.
  function detectKind(type, consigne, lines) {
    const t = `${type} ${consigne}`;
    if (lines.some(l => /^je ne peux pas [ée]couter$/i.test(l)) || /[ée]coutez|mots? manquants?|dict[ée]e/i.test(t)) return "dictee";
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

  // ---------- Glisser-déposer : lecture par la structure de la page ----------
  // Chaque étiquette de la réserve = un bloc avec 2 enfants au texte identique (le site en garde une copie).
  // Ça marche même quand l'étiquette est une phrase découpée en morceaux (mot souligné à part).
  const clean = s => String(s || "").replace(/\s+/g, " ").trim();
  // La copie cachée du site contient parfois le balisage brut (« Lieu (<I>poisson</I>) ») : on l'ignore.
  const noTags = s => clean(String(s || "").replace(/<\/?[a-z][^>]*>/gi, ""));
  function textOf(el) {
    let t = noTags(el.textContent);
    if (!/\s/.test(t) && (el.innerText || "").includes("\n")) t = clean(el.innerText.replace(/\n/g, " "));
    return t;
  }
  function underlined(el) {
    const out = [];
    for (const e of [el, ...el.querySelectorAll("*")]) {
      const t = clean(e.textContent);
      if (!t || t === clean(el.textContent) && e !== el) continue;
      const cs = getComputedStyle(e);
      if (e.tagName === "U" || /underline/.test(cs.textDecorationLine || cs.textDecoration || "")) {
        if (!out.some(o => o === t)) out.push(t);
      }
    }
    return out.filter(t => t.split(" ").length <= 3);
  }
  function findChips() {
    const chips = [];
    for (const el of document.body.querySelectorAll("div")) {
      const k = el.children;
      if (k.length !== 2) continue;
      const a = noTags(k[0].textContent);
      if (!a || a.length > 160 || a !== noTags(k[1].textContent)) continue;
      chips.push(el);
    }
    // Garde le bloc le plus extérieur de chaque étiquette.
    return chips.filter(c => !chips.some(o => o !== c && o.contains(c)));
  }
  // Regroupe les morceaux de texte qui sont sur la même ligne et côte à côte (« Le pronom est » + « COD »).
  function textBlocks(top, bottom, skip) {
    const pieces = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim() || skip.some(s => s.contains(n))) continue;
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      if (!b.width || b.top < top - 1 || b.bottom > bottom + 1) continue;
      pieces.push({ n, t: n.textContent, x1: b.left, x2: b.right, y1: b.top, y2: b.bottom });
    }
    const blocks = [];
    for (const p of pieces) {
      const lh = p.y2 - p.y1 || 18;
      const bl = blocks.find(b =>
        (Math.abs(b.last.y1 - p.y1) < lh * 0.6 && p.x1 - b.last.x2 < 30 && p.x1 >= b.last.x1 - 2) ||          // même ligne
        (p.y1 - b.y2 >= -2 && p.y1 - b.y2 < lh * 0.35 && Math.abs(p.x1 - b.x1) < 4));                         // ligne suivante d'un titre trop long
      if (bl) { bl.t += (/\s$/.test(bl.t) || /^\s/.test(p.t) ? "" : (Math.abs(bl.last.y1 - p.y1) < lh * 0.6 && p.x1 - bl.last.x2 < 2 ? "" : " ")) + p.t;
        bl.x1 = Math.min(bl.x1, p.x1); bl.x2 = Math.max(bl.x2, p.x2); bl.y2 = Math.max(bl.y2, p.y2); bl.last = p; }
      else blocks.push({ node: p.n, t: p.t, x1: p.x1, x2: p.x2, y1: p.y1, y2: p.y2, last: p });
    }
    return blocks.map(b => ({ ...b, t: clean(b.t) })).filter(b => b.t && !NOISE.test(b.t));
  }
  let ddMemo = null; // { head, labels:[], cats:[], soulignes:{} } : garde les étiquettes déjà déplacées
  function dragDropDom(head) {
    const chips = findChips().filter(c => c.getBoundingClientRect().width > 0);
    const labels = [], soulignes = {};
    for (const c of chips) {
      const kids = [...c.children];
      const vis = kids.find(k => k.getBoundingClientRect().width > 0 && !/<\/?[a-z]/i.test(k.textContent)) ||
        kids.find(k => k.getBoundingClientRect().width > 0) || kids[0];
      const t = textOf(vis);
      if (!t || labels.includes(t)) continue;
      labels.push(t);
      const u = underlined(vis);
      if (u.length) soulignes[t] = u;
    }
    let cats = [];
    if (labels.length) {
      const poolBottom = Math.max(...chips.map(c => c.getBoundingClientRect().bottom));
      const btn = [...document.body.querySelectorAll("div,button")].find(e => /^valider$/i.test(clean(e.textContent)) && e.getBoundingClientRect().width > 0);
      const bottom = btn ? btn.getBoundingClientRect().top : poolBottom + 900;
      const blocks = textBlocks(poolBottom, bottom, [...chips, ...(btn ? [btn] : [])]);
      if (blocks.length) {
        const top = Math.min(...blocks.map(b => b.y1));
        cats = blocks.filter(b => b.y1 - top < 14).sort((a, b) => a.x1 - b.x1).map(b => b.t);
      }
    }
    // Même question qu'avant (étiquettes en cours de placement) : on complète avec la mémoire.
    // (une nouvelle question a forcément au moins une étiquette jamais vue)
    if (ddMemo && ddMemo.head === head && labels.every(l => ddMemo.labels.includes(l))) return ddMemo;
    if (labels.length && cats.length >= 2) ddMemo = { head, labels, cats, soulignes };
    else if (!labels.length) return null;
    return { head, labels, cats, soulignes };
  }

  // Audio des dictées : le site télécharge un .mp3 par question (repéré au chargement).
  const audios = [];
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) if (/\.mp3(\?|$)/i.test(e.name) && !audios.includes(e.name)) audios.push(e.name);
      if (audios.length > 50) audios.splice(0, audios.length - 50);
      try { schedule(); } catch {} // (pas encore défini au tout premier appel)
    }).observe({ type: "resource", buffered: true });
  } catch {}
  const audioOwner = new Map(); // url → phrase à trous à laquelle il a servi
  function dicteeDom() {
    const inputs = [...document.body.querySelectorAll("input[type=text],input:not([type]),textarea")].filter(visible);
    if (!inputs.length) return null;
    let row = inputs[0];
    for (let k = 0; k < 8 && row; k++) { row = row.parentElement; if (row && clean(row.textContent).split(" ").length >= 2) break; }
    if (!row) return null;
    const parts = [];
    const w = document.createTreeWalker(row, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.currentNode; n; n = w.nextNode()) {
      if (n.nodeType === 1 && inputs.includes(n)) parts.push("___");
      else if (n.nodeType === 3 && clean(n.textContent)) parts.push(clean(n.textContent));
    }
    const template = clean(parts.join(" "));
    if (!template.includes("___")) return null;
    let audio = audios[audios.length - 1] || "";
    if (audio && audioOwner.has(audio) && audioOwner.get(audio) !== template) audio = ""; // ancien audio : on attend le nouveau
    if (audio) audioOwner.set(audio, template);
    return { template, audio, inputs };
  }

  // On n'agit que sur une vraie question (pas sur l'accueil, la sélection de module, etc.).
  function extract() {
    const lines = visibleLines();
    // Page d'exercice = URL /exercice (certains exercices n'ont ni « Valider » ni « Coup de pouce »).
    if (!/exercice/i.test(location.pathname) || !lines.some(l => EXO_MARK.test(l) || PROGRESS.test(l)) || lines.some(l => BILAN.test(l))) {
      return { type: "", consigne: "", kind: "autre", contenu: "", coupDePouce: "", etiquettes: [], categories: [], mots: [], signature: "" };
    }
    const iEnd = lines.findIndex(l => END_EXO.test(l));
    const exo = lines.slice(0, iEnd >= 0 ? iEnd : lines.length).filter(l => !NOISE.test(l));

    const iCdp = lines.findIndex(l => /^coup de pouce$/i.test(l));
    const iVoir = lines.findIndex((l, i) => i > iCdp && /^voir (plus|moins)$/i.test(l));
    const coupDePouce = iCdp < 0 ? "" :
      lines.slice(iCdp + 1, iVoir > iCdp ? iVoir : iCdp + 25).filter(l => !NOISE.test(l)).join("\n");

    const type = exo[0] || "";
    // La consigne peut tenir sur plusieurs lignes (« Si vous voyez une faute…, » / « sinon cliquez sur… »).
    let consigne = exo[1] || "", i = 2;
    while (i < exo.length && exo[i].split(" ").length > 3 && (/[,;:]$/.test(consigne) || /^[a-zà-ÿ]/.test(exo[i]))) {
      consigne += " " + exo[i++];
    }
    const kind = detectKind(type, consigne, lines);
    const body = exo.slice(i);
    const clickable = kind === "faute" || kind === "trouver";
    const contenu = clickable ? joinWords(body) : body.join("\n");
    const mots = clickable ? body.filter(l => l.split(" ").length <= 3) : [];

    let etiquettes = [], categories = [], soulignes = {}, ddContenu = "";
    if (kind === "glisser") {
      let dd = null;
      try { dd = dragDropDom(`${type}|${consigne}`); } catch {}
      if (dd && dd.labels.length && dd.cats.length >= 2) {
        etiquettes = dd.labels; categories = dd.cats; soulignes = dd.soulignes;
        // Contenu stable pendant qu'on déplace les étiquettes : la réponse reste affichée.
        ddContenu = [...etiquettes.map(l => soulignes[l] ? `${l} ⟨${soulignes[l].join(",")}⟩` : l), ...categories].join("\n");
      } else {
        etiquettes = body.filter(l => doubled.has(l));
        categories = body.filter(l => !doubled.has(l));
        if (!etiquettes.length) categories = []; // structure inconnue : l'IA triera à partir du contenu brut
      }
    }
    let audio = "", dictContenu = "";
    if (kind === "dictee") { const d = dicteeDom(); if (d) { dictContenu = d.template; audio = d.audio; } }
    const finalContenu = ddContenu || dictContenu || contenu;

    return {
      type, consigne, kind, contenu: finalContenu, coupDePouce, etiquettes, categories, soulignes, mots,
      boutonPasDeFaute: lines.some(l => NO_FAULT_BTN.test(l)), audio,
      brut: lines.join("\n").slice(0, 4000),
      signature: [type, consigne, finalContenu, audio].join("|")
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
    .fab { position: fixed; right: 20px; bottom: 176px; z-index: 2147483647; width: 52px; height: 52px; border-radius: 50%;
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
    .panel { position: fixed; right: 20px; bottom: 240px; z-index: 2147483647; width: clamp(300px, 28vw, 400px); max-width: calc(100vw - 24px);
      max-height: min(calc(100vh - 260px), 600px); max-height: min(calc(100dvh - 260px), 600px); display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--line);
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
    .auto { border: 1px solid var(--line); background: var(--bg2); color: var(--mut); border-radius: 999px; padding: 3px 10px;
      font: 700 11.5px/1.4 inherit; cursor: pointer; white-space: nowrap; }
    .auto[aria-pressed="true"] { background: var(--ok); border-color: var(--ok); color: #fff; }
    .automsg { margin: 0 0 8px; padding: 6px 10px; border-radius: 8px; background: var(--blue-bg); color: var(--blue); font-size: 12.5px; }

    .scroll { overflow: auto; overscroll-behavior: contain; padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 10px; }

    .ans { border-radius: 12px; overflow: hidden; border: 1px solid var(--ok-line); background: var(--ok-bg); animation: rise .25s cubic-bezier(.2,.8,.2,1); }
    .ans[hidden] { display: none; }
    .act { background: var(--act-bg); padding: 10px 12px; font-weight: 700; font-size: 15px; border-bottom: 1px solid var(--ok-line); }
    .act:empty { display: none; }
    .exp { padding: 8px 12px 10px; }
    .exp p { margin: 4px 0; }
    .exp.is-dd { padding: 0; } .exp.is-dd .dd-why { padding: 4px 12px 10px; } .exp ul { margin: 4px 0; padding-left: 18px; }
    .exp .why b:first-child { color: var(--ok); }
    .dd { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; padding: 10px; }
    .box { border-radius: 10px; border: 2px solid var(--c); background: var(--bg); overflow: hidden; }
    .box h5 { margin: 0; padding: 6px 10px; background: var(--c); color: #fff; font-size: 13px; font-weight: 750; }
    .box ul { list-style: none; margin: 0; padding: 8px; display: flex; flex-wrap: wrap; gap: 6px; }
    .box li { padding: 4px 10px; border-radius: 999px; background: var(--bg2); font-weight: 600; font-size: 13.5px; }
    .box li.none { background: none; color: var(--mut); font-weight: 400; font-style: italic; }
    .dd-ok { padding: 0 12px 2px; font-size: 11.5px; color: var(--mut); }
    .ex-more { margin-top: 8px; border-radius: 9px; background: var(--bg); border: 1px solid var(--ok-line); }
    .ex-more summary { list-style: none; cursor: pointer; padding: 7px 10px; font-size: 13px; font-weight: 600; color: var(--ok);
      display: flex; align-items: center; gap: 6px; user-select: none; }
    .ex-more summary::-webkit-details-marker { display: none; }
    .ex-more summary::before { content: "▸"; transition: transform .15s; }
    .ex-more[open] summary::before { transform: rotate(90deg); }
    .ex-more p { margin: 0; padding: 0 10px 9px; font-size: 13.5px; animation: rise .2s ease; }
    .wait { display: flex; align-items: center; gap: 8px; padding: 12px; border-radius: 12px; background: var(--ok-bg);
      border: 1px solid var(--ok-line); color: var(--ok); font-weight: 600; font-size: 13px; }
    .wait[hidden] { display: none; }
    .wait .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--ok-line); border-top-color: var(--ok); animation: spin .7s linear infinite; }

    .err { color: var(--err); font-size: 13px; }
    .err[hidden], .key[hidden] { display: none; }
    .err button { margin-left: 6px; border: 1px solid currentColor; background: transparent; color: inherit; border-radius: 7px; padding: 2px 8px; cursor: pointer; }
    .empty { color: var(--mut); text-align: center; padding: 18px 8px; }
    .delay { display: flex; align-items: center; gap: 8px; padding: 8px 14px; border-top: 1px solid var(--line); font-size: 12px; color: var(--mut); }
    .delay label { flex: 1; }
    .delay input { width: 64px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg2); color: var(--fg); font: inherit; text-align: center; }
    .delay input:focus { outline: 2px solid var(--blue); outline-offset: -1px; }
    .key { padding: 9px 14px 10px; border-top: 1px solid var(--line); font-size: 12px; color: var(--mut); }
    .key .row { display: flex; gap: 6px; margin-top: 5px; }
    .key input { flex: 1; min-width: 0; padding: 6px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg2); color: var(--fg); font: inherit; text-overflow: ellipsis; }
    .key input:focus { outline: 2px solid var(--blue); outline-offset: -1px; }
    .key button { padding: 6px 11px; border: none; border-radius: 8px; background: var(--blue); color: #fff; font-weight: 700; cursor: pointer; }
    .key a { color: var(--blue); text-decoration: none; font-weight: 600; } .key a:hover { text-decoration: underline; }
    .key .top { display: flex; justify-content: space-between; gap: 8px; }
    .kmsg.ok { color: var(--ok); } .kmsg.ko { color: var(--err); }
    @keyframes spin { to { transform: rotate(360deg); } }
    @keyframes pulse { 50% { opacity: .3; } }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    /* Petites hauteurs (fenêtre réduite, écran 13") : le panneau utilise toute la hauteur disponible */
    @media (max-height: 640px) {
      .panel { bottom: auto; top: 12px; max-height: calc(100dvh - 24px); right: 84px; }
    }
    /* Mobile / fenêtre étroite : panneau en bas de l'écran, pleine largeur */
    @media (max-width: 600px) {
      .panel { left: 8px !important; right: 8px !important; top: auto !important; bottom: 8px !important; width: auto;
        max-width: none; max-height: 72dvh; border-radius: 18px; transform-origin: bottom center !important; }
      header { cursor: default; padding-top: 14px; position: relative; }
      header::before { content: ""; position: absolute; top: 5px; left: 50%; width: 36px; height: 4px; margin-left: -18px;
        border-radius: 2px; background: var(--line); }
      .fab { right: 14px; bottom: 170px; width: 48px; height: 48px; font-size: 21px; }
      .vc.open .fab { opacity: 0; pointer-events: none; transform: scale(.6); }
      .icon { width: 36px; height: 36px; font-size: 17px; }
      .key input, .key button { padding: 9px 11px; font-size: 16px; } /* 16px : évite le zoom auto sur iOS */
      .scroll { padding: 10px 12px 12px; }
    }
    @media (prefers-reduced-motion: reduce) { *, *::before { animation: none !important; transition: none !important; } }
  </style>
  <div class="vc">
    <button class="fab" data-s="idle" title="Voltaire Coach (Alt+H)" aria-label="Ouvrir Voltaire Coach"><span class="ring"></span>💡<span class="dot"></span></button>
    <section class="panel" role="dialog" aria-label="Voltaire Coach">
      <header>
        <span class="t">💡 Voltaire Coach</span>
        <span class="chip" data-s="idle">En attente</span>
        <button class="auto" aria-pressed="false" title="Mode auto : répond, valide et passe à la question suivante tout seul">▶ Auto</button>
        <button class="icon x" title="Fermer (Échap)" aria-label="Fermer">✕</button>
      </header>
      <div class="scroll">
        <div class="automsg" hidden></div>
        <div class="empty" hidden>Ouvre un exercice : la réponse se prépare toute seule.</div>
        <div class="wait" hidden><span class="spin"></span> Analyse de la question…</div>
        <div class="ans" hidden><div class="act"></div><div class="exp"></div></div>
        <div class="err" hidden><span></span><button>Réessayer</button></div>
      </div>
      <div class="delay" title="Mode auto : temps d'attente avant de répondre à chaque question">
        <label for="vc-delay">⏱ Attente avant de répondre (mode auto)</label>
        <input id="vc-delay" type="number" min="0" max="120" step="1" value="0" inputmode="numeric"> s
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
    keyBtn: $(".key button"), kmsg: $(".kmsg"), empty: $(".empty"), wait: $(".wait"), ans: $(".ans"), act: $(".act"), exp: $(".exp"), err: $(".err"), errMsg: $(".err span"),
    errBtn: $(".err button"), auto: $(".auto"), autoMsg: $(".automsg"), delay: $(".delay input")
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
  const BOX_COLORS = ["#2563eb", "#db2777", "#7c3aed", "#ea580c", "#0d9488", "#65a30d"];
  function formatDragDrop(d) {
    const boxes = (d.categories || []).map((c, i) => `
      <div class="box" style="--c:${BOX_COLORS[i % BOX_COLORS.length]}">
        <h5>${esc(c.nom)}</h5>
        <ul>${(c.elements || []).length ? c.elements.map(e => `<li>${esc(e)}</li>`).join("") : `<li class="none">aucune</li>`}</ul>
      </div>`).join("");
    const why = d.pourquoi ? `<p class="why"><b>Pourquoi :</b> ${inline(esc(d.pourquoi))}</p>` : "";
    const ex = d.exemple ? `<details class="ex-more"><summary>Voir un exemple</summary><p>${inline(esc(d.exemple))}</p></details>` : "";
    return {
      dd: true,
      action: "👉 Place les étiquettes comme ceci :",
      html: `<div class="dd">${boxes}</div>${d.regle ? `<div class="dd-ok">✓ Règle de grammaire appliquée : résultat sûr</div>` : d.verifie ? `<div class="dd-ok">✓ Vérifié deux fois par l'IA</div>` : ""}<div class="dd-why">${why}${ex}</div>`
    };
  }

  // « Clique sur « vos », « collègues » » → « vos collègues » quand les mots se suivent dans la phrase :
  // le site accepte un seul clic sur n'importe quel mot du groupe.
  function groupWords(a, ex) {
    const ws = [...a.matchAll(/«\s*([^»]+?)\s*»/g)].map(m => m[1].trim());
    if (ws.length < 2 || ex?.kind !== "trouver") return a;
    const flat = s => s.replace(/[’']/g, "' ").replace(/[\s\u00a0]+/g, " ").trim().toLowerCase();
    const strip = t => t.replace(/^[«"(]+|[»".,;:!?)]+$/g, "");
    // Mots de la phrase (l'apostrophe sépare : « l'enfant » → « l' », « enfant »).
    const toks = (ex.contenu || "").split("\n").find(l => ws.every(w => flat(l).includes(flat(w)))) || "";
    const words = toks.replace(/([’'])/g, "$1 ").split(/\s+/).filter(Boolean);
    const want = ws.flatMap(w => flat(w).split(" "));
    const LINK = /^(et|ou|ni|,)$/i;
    for (let st = 0; st < words.length; st++) {
      let i = st, j = 0;
      while (i < words.length && j < want.length) {
        const w = flat(strip(words[i]));
        if (w === want[j]) { i++; j++; }
        else if (j && LINK.test(w)) i++;
        else break;
      }
      if (j === want.length) {
        const span = words.slice(st, i).join(" ").replace(/([’']) /g, "$1").replace(/[.,;:!?]+$/, "");
        return a.replace(/«[\s\S]*»/, `« ${span} »`) + " (un clic suffit)";
      }
    }
    return a;
  }

  function formatAnswer(text, ex) {
    if (text.startsWith('{"dragdrop"')) {
      try { return formatDragDrop(JSON.parse(text).dragdrop); } catch {}
    }
    const lines = esc(text).split("\n").map(l => l.trim());
    let action = "";
    const i = lines.findIndex(l => /👉|^\*\*.*(clique|mots à cliquer|réponse|classement)/i.test(l));
    if (i >= 0 && i < 3) {
      let a = lines.splice(i, 1)[0].replace(/^[-*]\s+/, "").replace(/\*\*/g, "");
      // Juste « 👉 Clique sur « mot » » : on coupe tout ce qui suit le guillemet fermant (correction, parenthèses…).
      a = a.replace(/\s*[(—–→].*$/, ""); // retire « (faute → correction …) » éventuel
      const m = a.match(/^(.*?clique.*«[^»]*»)/i); // garde jusqu'au dernier mot cité (plusieurs mots possibles)
      if (m) a = m[1];
      action = inline(groupWords(a.trim(), ex));
    }
    let example = "";
    const ie = lines.findIndex(l => /^(\*\*)?\s*exemple\s*:?/i.test(l));
    if (ie >= 0) example = inline(lines.splice(ie, 1)[0].replace(/^(\*\*)?\s*exemple\s*:?\s*(\*\*)?\s*:?\s*/i, ""));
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
    if (example) html.push(`<details class="ex-more"><summary>Voir un exemple</summary><p>${example}</p></details>`);
    return { action, html: html.join("") };
  }

  // ---------- Préchargement ----------
  // Nouvelle question → 1) consigne, 2) texte, 3) requête IA en arrière-plan, puis affichage dès que prête.
  const cache = new Map(); // clé → { lines:Set, status, text, error }
  const lineSet = ex => new Set(ex.contenu.split("\n").map(l => l.trim()).filter(Boolean));
  const head = ex => `${ex.type}|${ex.consigne}`;
  const keyOf = ex => `${head(ex)}|${[...lineSet(ex)].sort().join("¦")}`;

  // Même question = mêmes lignes exactement (l'ordre peut changer quand on déplace des étiquettes).
  // Pas de correspondance partielle : sinon une lecture incomplète pendant le chargement
  // pouvait resservir la réponse d'une ANCIENNE question.
  function findEntry(ex) {
    return cache.get(keyOf(ex)) || null;
  }

  // Une question est « prête à envoyer » seulement si elle est entièrement affichée.
  function complete(ex) {
    if (!ex.consigne || !ex.contenu) return false;
    if (ex.kind === "glisser") return ex.etiquettes.length >= 2 && ex.categories.length >= 2;
    if (ex.kind === "faute" || ex.kind === "trouver") return ex.mots.length >= 2;
    if (ex.kind === "dictee") return !!ex.audio && ex.contenu.includes("___");
    return true;
  }

  function prefetch(ex, force = false) {
    const existing = findEntry(ex);
    if (existing && !(force && existing.status === "error")) return existing;
    if (!complete(ex)) return null; // page encore en train de charger : on attend le prochain changement
    const key = keyOf(ex);
    const entry = { lines: lineSet(ex), status: "loading", text: "", error: "" };
    cache.set(key, entry);
    while (cache.size > 30) cache.delete(cache.keys().next().value);
    chrome.runtime.sendMessage({ type: "vc-ask", exercise: ex, key })
      .catch(() => ({ ok: false, error: "Extension mise à jour : actualise la page (F5)." }))
      .then(res => {
        if (res?.ok) { entry.status = "ready"; entry.text = res.text; entry.fmt = formatAnswer(res.text, ex); }
        else { entry.status = "error"; entry.error = res?.error || "Pas de réponse."; }
        update();
        autoTick();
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

    setAttr(ui.keyInput, "placeholder", hasKey ? "✓ Clé enregistrée · coller pour changer" : "gsk_…");
    const noEx = !ex?.consigne;
    setHidden(ui.empty, !noEx);
    setHidden(ui.wait, noEx || s !== "loading");
    setHidden(ui.ans, noEx || s !== "ready");
    setHidden(ui.err, noEx || s !== "error");
    if (noEx) return;

    const waitMsg = ex.kind === "glisser" ? " Classement + double vérification…" : ex.kind === "dictee" ? " Écoute de l'audio…" : " Analyse de la question…";
    setText(ui.wait.lastChild, hasKey ? waitMsg : `${waitMsg} (sans clé Groq, jusqu’à ~45 s par passe)`);

    if (s === "ready" && ui.ans.dataset.for !== entry.text) {
      ui.ans.dataset.for = entry.text;
      ui.act.innerHTML = entry.fmt.action;
      ui.exp.innerHTML = entry.fmt.html;
      ui.exp.className = entry.fmt.dd ? "exp is-dd" : "exp";
    }
    if (s === "error") setText(ui.errMsg, `⚠️ ${entry.error}`);
  }

  function retry() {
    if (current?.ex?.consigne) { prefetch(current.ex, true); update(); }
  }

  // ---------- Ouverture, position, raccourcis ----------
  const store = chrome.storage?.local;
  const vcRoot = $(".vc");
  const narrow = window.matchMedia("(max-width: 600px)");
  function setOpen(open, save = true) {
    ui.panel.classList.toggle("open", open);
    vcRoot.classList.toggle("open", open);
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
  let savedPos = null;
  ui.header.addEventListener("pointerdown", e => {
    if (e.target.closest("button") || narrow.matches) return; // pas de déplacement sur mobile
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
      if (last) { savedPos = last; store?.set({ vcPos: last }).catch(() => {}); }
    };
    ui.header.addEventListener("pointermove", move);
    ui.header.addEventListener("pointerup", up, { once: true });
    ui.header.addEventListener("pointercancel", up, { once: true });
  });
  ui.header.addEventListener("dblclick", () => {
    Object.assign(ui.panel.style, { left: "", top: "", right: "", bottom: "", transformOrigin: "" });
    savedPos = null;
    store?.remove("vcPos").catch(() => {});
  });
  // Fenêtre redimensionnée : le panneau déplacé reste toujours visible.
  let rz = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(rz);
    rz = requestAnimationFrame(() => { if (savedPos && !narrow.matches) place(savedPos); });
  }, { passive: true });

  store?.get(["vcOpen", "vcPos"]).then(v => { savedPos = v.vcPos || null; place(v.vcPos); if (v.vcOpen) setOpen(true, false); }).catch(() => {});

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


  // ---------- Mode auto : répond, valide et passe à la suite tout seul ----------
  // Uniquement sur les exercices d'entraînement (jamais sur une évaluation, un test blanc ou une certification).
  const NOT_TRAINING = /(test blanc|évaluation|evaluation|certification|examen)/i;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Clé de comparaison tolérante : sans accents, guillemets, tirets ni espaces.
  const nk = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
  const human = () => sleep(700 + Math.random() * 700);
  let autoOn = false, autoBusy = false, autoDone = "", autoFails = 0, autoDelay = 0;
  const clampDelay = v => Math.max(0, Math.min(120, Math.round(Number(v) || 0)));
  ui.delay.addEventListener("change", () => {
    autoDelay = clampDelay(ui.delay.value);
    ui.delay.value = autoDelay;
    chrome.storage?.sync?.set({ vcDelay: autoDelay }).catch(() => {}); // sync : survit à une réinstallation
  });
  chrome.storage?.sync?.get("vcDelay").then(v => { autoDelay = clampDelay(v?.vcDelay); ui.delay.value = autoDelay; }).catch(() => {});
  // Attente réglée par l'utilisateur, avec compte à rebours ; s'arrête si l'auto est coupé ou si la question change.
  async function countdown(sig) {
    for (let left = autoDelay; left > 0; left--) {
      if (!autoOn || current?.ex?.signature !== sig) return false;
      autoMsg(`Réponse dans ${left} s…`);
      await sleep(1000);
    }
    return autoOn && current?.ex?.signature === sig;
  }

  function autoMsg(t) { setText(ui.autoMsg, t || ""); setHidden(ui.autoMsg, !t || !autoOn); }
  function setAuto(on, save = true) {
    autoOn = on; autoFails = 0;
    setAttr(ui.auto, "aria-pressed", String(on));
    setText(ui.auto, on ? "⏸ Auto" : "▶ Auto");
    autoMsg(on ? "Mode auto activé." : "");
    if (save) store?.set({ vcAuto: on }).catch(() => {});
    if (on) autoTick();
  }
  ui.auto.onclick = () => setAuto(!autoOn);

  // Clic « comme une souris » sur l'élément réellement visible à cet endroit.
  async function press(el, at) {
    let r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) {          // hors écran : on le fait défiler au centre
      el.scrollIntoView({ block: "center" });
      await sleep(350);                                  // le site annule un clic pendant un défilement
      const r2 = el.getBoundingClientRect();
      if (at) at = [at[0] + r2.left - r.left, at[1] + r2.top - r.top];
      r = r2;
    }
    const x = at ? at[0] : r.left + r.width / 2, y = at ? at[1] : r.top + r.height / 2;
    // Le panneau du coach ne doit jamais intercepter le clic (il peut recouvrir une zone de dépôt).
    const pe = host.style.pointerEvents;
    host.style.pointerEvents = "none";
    let t = document.elementFromPoint(x, y);
    host.style.pointerEvents = pe;
    if (!t || t === host || !el.contains(t) && !t.contains(el) && at == null) t = el;
    const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: 1 };
    const po = { ...o, pointerId: 1, pointerType: "mouse", isPrimary: true };
    t.dispatchEvent(new PointerEvent("pointerover", po));
    t.dispatchEvent(new PointerEvent("pointerdown", po));
    t.dispatchEvent(new MouseEvent("mousedown", o));
    t.dispatchEvent(new PointerEvent("pointerup", { ...po, buttons: 0 }));
    t.dispatchEvent(new MouseEvent("mouseup", { ...o, buttons: 0 }));
    t.dispatchEvent(new MouseEvent("click", { ...o, buttons: 0 }));
  }
  // Étiquette réellement présente dans la réserve : le site y laisse une copie fantôme (opacité 0,
  // non cliquable) de chaque étiquette déjà placée.
  function live(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // (pas pointer-events : le site met « none » sur ses conteneurs, avec des enfants cliquables)
      if (cs.opacity === "0" || cs.visibility === "hidden") return false;
    }
    return true;
  }
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight + 2000; };
  // Bouton du site par son texte exact (« VALIDER », « SUIVANT », « Il n'y a pas de faute »…).
  function button(re) {
    const all = [...document.body.querySelectorAll("button,[role=button],div")].filter(e => re.test(clean(e.textContent)) && visible(e));
    return all.find(e => !all.some(o => o !== e && e.contains(o))) || null; // le plus précis
  }
  // Mot de la phrase : nœud texte dont le contenu (sans ponctuation) vaut le mot.
  function wordEl(word) {
    const want = clean(word).toLowerCase().replace(/[’]/g, "'");
    const cdp = button(/^coup de pouce$/i), limit = cdp ? cdp.getBoundingClientRect().top : Infinity;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n, loose = null;
    while ((n = w.nextNode())) {
      const t = clean(n.textContent).toLowerCase().replace(/[’]/g, "'");
      if (!t || !n.parentElement || !visible(n.parentElement)) continue;
      const top = n.parentElement.getBoundingClientRect().top;
      if (top > limit) continue;
      if (t === want || t.replace(/^[«"(]+|[»".,;:!?)…]+$/g, "") === want) return n.parentElement;
      if (!loose && t.split(" ").length <= 3 && t.split(/[\s'-]/).includes(want)) loose = n.parentElement;
    }
    return loose;
  }

  async function autoAnswer(ex, entry) {
    if (ex.kind === "glisser") {
      let d; try { d = JSON.parse(entry.text).dragdrop; } catch { return false; }
      // Position des titres de catégories (mesurée avant de déplacer quoi que ce soit).
      const chips0 = findChips().filter(visible).filter(live);
      if (!chips0.length) {                         // tout est déjà placé (essai précédent) : il ne reste qu'à valider
        if (!findChips().filter(visible).length) return false; // aucune trace d'étiquette : page pas encore prête
        const v = button(/^valider$/i);
        if (!v) return false;
        await press(v);
        return true;
      }
      const poolBottom = Math.max(...chips0.map(c => c.getBoundingClientRect().bottom));
      const vb = button(/^valider$/i);
      const blocks = textBlocks(poolBottom, vb ? vb.getBoundingClientRect().top : poolBottom + 900, [...chips0, ...(vb ? [vb] : [])]);
      // Zone de dépôt = le grand cadre juste sous chaque titre (repérée tant qu'elle est vide).
      const rectOf = n => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
      const zones = {};
      for (const c of d.categories || []) {
        const b = blocks.find(b => nk(b.t) === nk(c.nom)) || blocks.find(b => nk(b.t).startsWith(nk(c.nom).slice(0, 10)));
        if (!b) return false;
        b.node.parentElement.scrollIntoView({ block: "center" });
        await sleep(350);
        const t = rectOf(b.node);
        host.style.pointerEvents = "none";
        let el = document.elementFromPoint(t.left + 10, t.bottom + 30);
        host.style.pointerEvents = "";
        // Le cadre de dépôt (bordure pointillée) — pas une étiquette déjà posée dedans.
        const chipsNow = findChips();
        let zone = null, big = null;
        for (let e = el; e && e !== document.body; e = e.parentElement) {
          const r = e.getBoundingClientRect();
          if (r.top < t.top || chipsNow.some(ch => ch === e || ch.contains(e))) continue;
          if (getComputedStyle(e).borderStyle.includes("dashed")) { zone = e; break; }
          if (!big && r.height >= 120 && r.width < innerWidth * 0.6) big = e;
        }
        zone = zone || big;
        if (!zone) return false;
        zones[c.nom] = { el: zone, title: b.node };
      }
      for (const c of d.categories || []) {
        for (const label of c.elements || []) {
          if (!autoOn) return true;
          const top = rectOf(zones[c.nom].title).top;
          const chip = findChips().filter(visible).filter(live).find(ch => {
            const kids = [...ch.children];
            const vis = kids.find(k => k.getBoundingClientRect().width > 0 && !/<\/?[a-z]/i.test(k.textContent)) || kids[0];
            return nk(textOf(vis)) === nk(label) && ch.getBoundingClientRect().bottom <= top + 2;
          });
          if (!chip) continue; // déjà placée
          await press(chip);
          await sleep(350 + Math.random() * 300);
          const z = zones[c.nom].el.getBoundingClientRect();
          await press(zones[c.nom].el, [z.left + 24, z.bottom - 10]); // coin bas-gauche du cadre : toujours une place libre
          await sleep(450 + Math.random() * 350);
        }
      }
      // Une étiquette est restée dans la réserve ? On ne valide pas : on réessaie (puis pause).
      const firstTop = Math.min(...Object.values(zones).map(z => rectOf(z.title).top));
      if (findChips().filter(visible).filter(live).some(ch => ch.getBoundingClientRect().bottom <= firstTop + 2)) return false;
      await human();
      const v = button(/^valider$/i);
      if (!v) return false;
      await press(v);
      return true;
    }
    if (ex.kind === "dictee") {
      const line = (entry.text.split("\n").find(l => l.includes("👉")) || "");
      const words = [...line.matchAll(/«\s*([^»]+?)\s*»/g)].map(m => m[1]);
      const d = dicteeDom();
      if (!d || !words.length || d.inputs.length !== words.length) return false;
      const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      for (let k = 0; k < words.length; k++) {
        const inp = d.inputs[k];
        await press(inp);
        inp.focus();
        (inp instanceof HTMLTextAreaElement ? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set : setVal).call(inp, words[k]);
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(300 + Math.random() * 300);
      }
      if (d.inputs.some((inp, k) => inp.value !== words[k])) return false;
      await human();
      const v = button(/^valider( la réponse)?$/i);
      if (!v) return false;
      await press(v);
      return true;
    }
    if (ex.kind === "faute" || ex.kind === "trouver") {
      const line = entry.text.split("\n").find(l => /clique|👉/i.test(l)) || entry.text.split("\n")[0] || "";
      if (/il n.?y a pas de faute|aucune faute/i.test(line) || (/\bcorrecte?\b/i.test(line) && !/«/.test(line))) {
        const b = button(/^(il n['’]y a pas de faute|aucune faute)$/i);
        if (!b) return false;
        await press(b); return true;
      }
      const ws = [...line.matchAll(/«\s*([^»]+?)\s*»/g)].map(m => m[1].trim()).filter(Boolean);
      if (!ws.length) return false;
      // Un groupe : un clic sur le mot le plus long suffit. Plusieurs mots séparés : on les clique tous.
      const group = ex.kind === "trouver" && /un clic suffit/.test(entry.fmt?.action || "");
      const targets = group ? [ws.slice().sort((a, b) => b.length - a.length)[0]] : ws;
      for (const w of targets) {
        if (REVUE.test(document.body.innerText)) break; // le site a déjà validé
        const el = wordEl(w) || wordEl(w.split(/\s+/).sort((a, b) => b.length - a.length)[0]);
        if (!el) return false;
        await press(el);
        await sleep(500 + Math.random() * 300);
      }
      const v = button(/^valider$/i);
      if (v && !REVUE.test(document.body.innerText)) { await sleep(300); await press(v); }
      return true;
    }
    return false;
  }

  async function autoTick() {
    if (!autoOn || autoBusy || document.hidden) return;
    if (!/exercice/i.test(location.pathname)) return autoMsg("Mode auto : ouvre un exercice d'entraînement.");
    const txt = document.body?.innerText || "";
    if (NOT_TRAINING.test(txt.slice(0, 400))) return autoMsg("Mode auto en pause : désactivé pendant les évaluations et tests.");
    autoBusy = true;
    try {
      if (/(^|\n)\s*continuer\s*(\n|$)/i.test(txt) && !visibleLines().some(l => BILAN.test(l))) {
        // fenêtre au milieu de la série (« +1 Règle acquise », « Question cruciale »…) : le Continuer au premier plan
        const c = [...document.body.querySelectorAll("button,[role=button]")].find(e => {
          if (!/^continuer$/i.test(clean(e.textContent))) return false;
          const r = e.getBoundingClientRect();
          if (!r.width || r.bottom < 0 || r.top > innerHeight) return false;
          host.style.pointerEvents = "none";
          const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          host.style.pointerEvents = "";
          return t && (e.contains(t) || t.contains(e));
        });
        if (c) { await human(); await press(c); autoMsg("Fenêtre fermée — on continue."); await sleep(1200); return; }
      }
      if (REVUE.test(txt)) {                       // correction affichée → question suivante
        await human();
        const b = button(/^suivant$/i);
        if (b) { await press(b); autoMsg("Question suivante…"); }
        await sleep(1200);
        return;
      }
      if (visibleLines().some(l => BILAN.test(l))) { autoMsg("Série terminée : clique « Retour au menu » puis « Continuer » pour la suivante."); return; }
      const ex = current?.ex, entry = ex ? findEntry(ex) : null;
      if (!ex?.consigne || entry?.status !== "ready" || autoDone === ex.signature) return;
      autoDone = ex.signature;
      if (!(await countdown(ex.signature))) { autoDone = ""; return; }
      autoMsg("Réponse en cours…");
      await human();
      const ok = await autoAnswer(ex, entry);
      if (ok) { autoFails = 0; autoMsg("Réponse envoyée."); }
      else if (++autoFails >= 2) {
        setAuto(false, false);
        setText(ui.autoMsg, "Mode auto en pause : je n'arrive pas à répondre seul ici. Réponds à la main puis clique ▶ Auto.");
        setHidden(ui.autoMsg, false);
      }
      else { autoDone = ""; autoMsg("Je réessaie…"); }
      await sleep(900);
    } catch { autoMsg("Mode auto : erreur, je réessaie."); }
    finally { autoBusy = false; schedule(); }
  }
  store?.get("vcAuto").then(v => setAuto(!!v?.vcAuto, false)).catch(() => {});

  // ---------- Détection des nouvelles questions (léger) ----------
  // On attend que la page soit stable, puis on lit le texte pendant un moment creux du navigateur.
  const idle = window.requestIdleCallback || (cb => setTimeout(cb, 1));
  let timer = 0, lastSig = null;
  function scan() {
    timer = 0;
    if (document.hidden) return;
    // Correction affichée (« Revoir l'exercice ») : la question est finie, on garde la réponse
    // au lieu de relancer l'IA sur la page enrichie de la règle.
    if (lastSig && /exercice/i.test(location.pathname) && REVUE.test(document.body?.innerText || "")) return autoTick();
    const ex = extract();
    if (ex.signature === lastSig) return autoTick();
    lastSig = ex.signature;
    current = { ex };
    prefetch(ex);
    update();
    autoTick();
  }
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => idle(scan, { timeout: 300 }), 200);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
  schedule();

  window.__voltaireCoachExtract = extract; // pour déboguer dans la console
})();
