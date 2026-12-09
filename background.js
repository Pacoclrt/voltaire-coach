// Voltaire Coach — service worker : appelle l'IA (Pollinations gratuit, ou Groq/Gemini si une clé est fournie).

const SYSTEM = `Tu es un professeur de français bienveillant et rigoureux qui aide un élève sur un exercice Projet Voltaire (orthographe, grammaire, conjugaison, accords).
Tu reçois le type d'exercice, la consigne, le contenu extrait de la page et parfois le « coup de pouce » (rappel de règle) affiché par le site.
Réfléchis soigneusement avant de répondre : vérifie chaque mot (accords, homophones, conjugaison, participes passés, ponctuation).
Méthode : pour chaque mot douteux, fais un test de remplacement (a → avait ; à → pas remplaçable ; ces → ceux-ci ; ses → les siens ; leur devant un verbe → lui, donc invariable ; ou → ou bien ; on → il ; ont → avaient ; -er → vendre / -é → vendu). Un nom peut avoir deux sens (un/une livre, tour, mode, poste…) : choisis le sens donné par la phrase.
Pluriels : -eau, -au, -eu → x (sauf bleu, pneu, émeu, landau, sarrau) ; -ou → s sauf bijou, caillou, chou, genou, hibou, joujou, pou ; -al → aux sauf bal, carnaval, chacal, festival, récital, régal ; tout nom non fini par s, x, z change au pluriel (une faim → des faims).
Si la phrase est déjà correcte, dis-le : ne crée jamais une faute qui n'existe pas.
Réponds toujours en français, de façon courte et claire, en Markdown simple (gras avec **, listes avec -). Pas de titre.`;

// Ce qu'on attend selon le type d'exercice détecté par le content script.
const KIND = {
  faute: {
    desc: `Exercice « Trouver la faute » : la phrase contient AU PLUS une faute. L'élève doit cliquer sur le mot fautif, ou sur le bouton « Il n'y a pas de faute » si la phrase est correcte.`,
    answer: `Commence par une ligne exactement sous l'une de ces formes :
**👉 Clique sur « MOT »**   (MOT copié EXACTEMENT tel qu'il apparaît dans la liste des mots cliquables, ex. « d'appel » et pas « appel » ; rien d'autre sur cette ligne)
ou
**👉 Clique sur « Il n'y a pas de faute »**
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum) qui justifie CETTE réponse avec les mots MÊMES de l'exercice (ex. « On dit un musée, au masculin. » ou « « leur » se rapporte à « ils », donc il s'accorde. »). INTERDIT : les règles générales, les « en général », « souvent », « sauf exceptions » et les listes de terminaisons. N'écris que ce qui est vrai à coup sûr.
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte et parfaitement correcte (pas celle de l'exercice) qui utilise le même mot ou la même construction, avec ce mot en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  glisser: {
    desc: `Exercice « Cliquer / Déposer » : l'élève doit placer chaque étiquette dans la bonne catégorie (les catégories sont en général les dernières lignes du contenu).`,
    answer: `Commence par **👉 Classement :** puis une ligne par catégorie sous forme de liste : - **Catégorie** : étiquette 1, étiquette 2…
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum) qui justifie CETTE réponse avec les mots MÊMES de l'exercice (ex. « On dit un musée, au masculin. » ou « « leur » se rapporte à « ils », donc il s'accorde. »). INTERDIT : les règles générales, les « en général », « souvent », « sauf exceptions » et les listes de terminaisons. N'écris que ce qui est vrai à coup sûr.
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte et parfaitement correcte (pas celle de l'exercice) qui utilise le même mot ou la même construction, avec ce mot en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  trouver: {
    desc: `Exercice « Trouver / Cliquer sur les mots » : l'élève doit cliquer sur tous les mots de la phrase qui correspondent à la consigne (par ex. tous les noms).`,
    answer: `Commence par une ligne exactement sous la forme **👉 Clique sur « MOT1 », « MOT2 »** (les mots à cliquer, dans l'ordre de la phrase, copiés tels qu'ils apparaissent dans la liste des mots cliquables).
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum) qui justifie CETTE réponse avec les mots MÊMES de l'exercice (ex. « On dit un musée, au masculin. » ou « « leur » se rapporte à « ils », donc il s'accorde. »). INTERDIT : les règles générales, les « en général », « souvent », « sauf exceptions » et les listes de terminaisons. N'écris que ce qui est vrai à coup sûr.
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte et parfaitement correcte (pas celle de l'exercice) qui utilise le même mot ou la même construction, avec ce mot en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  completer: {
    desc: `Exercice à compléter : l'élève doit écrire ou choisir la bonne forme.`,
    answer: `Commence par **👉 Réponse :** suivie de la ou des bonnes formes en gras.
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum) qui justifie CETTE réponse avec les mots MÊMES de l'exercice (ex. « On dit un musée, au masculin. » ou « « leur » se rapporte à « ils », donc il s'accorde. »). INTERDIT : les règles générales, les « en général », « souvent », « sauf exceptions » et les listes de terminaisons. N'écris que ce qui est vrai à coup sûr.
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte et parfaitement correcte (pas celle de l'exercice) qui utilise le même mot ou la même construction, avec ce mot en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  autre: {
    desc: `Type d'exercice non reconnu : déduis-le de la consigne.`,
    answer: `Commence par **👉 Réponse :** suivie de la réponse complète en gras.
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum) qui justifie CETTE réponse avec les mots MÊMES de l'exercice (ex. « On dit un musée, au masculin. » ou « « leur » se rapporte à « ils », donc il s'accorde. »). INTERDIT : les règles générales, les « en général », « souvent », « sauf exceptions » et les listes de terminaisons. N'écris que ce qui est vrai à coup sûr.
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte et parfaitement correcte (pas celle de l'exercice) qui utilise le même mot ou la même construction, avec ce mot en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  }
};

function buildUser(ex) {
  const kind = KIND[ex.kind] || KIND.autre;
  const parts = [
    kind.desc,
    `Type affiché : ${ex.type || "inconnu"}`,
    `Consigne : ${ex.consigne || "inconnue"}`,
    `Contenu de l'exercice :\n${ex.contenu || "(vide)"}`
  ];
  if (ex.mots?.length) parts.push(`Mots cliquables, dans l'ordre : ${ex.mots.map(m => `« ${m} »`).join(" ")}`);
  if (ex.kind === "faute") parts.push(`Bouton « Il n'y a pas de faute » présent : ${ex.boutonPasDeFaute ? "oui" : "non"}`);
  if (ex.coupDePouce) parts.push(`Coup de pouce affiché par le site :\n${ex.coupDePouce.slice(0, 700)}`);
  if (!ex.contenu || ex.contenu.length < 5) parts.push(`Texte brut de la page (secours) :\n${ex.brut}`);
  parts.push(`\nTA TÂCHE :\n${kind.answer}`);
  return parts.join("\n\n");
}

async function callPollinations(messages, opts = {}, attempt = 0) {
  const r = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "openai", messages, private: true, ...(opts.json ? { response_format: { type: "json_object" } } : {}) })
  });
  // Limite gratuite anonyme : 1 réponse / ~45 s par IP → on attend puis on réessaie.
  if ((r.status === 402 || r.status === 429 || r.status === 503) && attempt < 3) {
    let wait = 46;
    try {
      const m = (await r.json())?.error?.message?.match(/after (\d+)s/);
      if (m) wait = Number(m[1]) + 2;
    } catch {}
    await new Promise(res => setTimeout(res, Math.min(wait, 50) * 1000));
    return callPollinations(messages, opts, attempt + 1);
  }
  if (!r.ok) throw new Error(`Pollinations HTTP ${r.status}`);
  const j = await r.json();
  return j.choices?.[0]?.message?.content;
}

// Modèles du plan gratuit Groq (chacun a son propre quota) : le 1er est le plus fiable,
// les suivants prennent le relais s'il est saturé (HTTP 429) ou indisponible.
const GROQ_MODELS = [
  { id: "openai/gpt-oss-120b", effort: true },
  { id: "openai/gpt-oss-20b", effort: true },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_format: "hidden" } }
];

// opts.effort : "low" (rapide) | "medium" | "high" (réfléchit plus, pour les vérifications)
// opts.json   : impose une réponse JSON valide
// Modèles au quota épuisé : on les saute pendant leur délai d'attente (réponse plus rapide).
const groqCooldown = new Map();
async function callGroq(messages, key, opts = {}) {
  const errors = [];
  const models = GROQ_MODELS.filter(m => (groqCooldown.get(m.id) || 0) < Date.now());
  for (const m of models.length ? models : GROQ_MODELS) {
    const body = {
      model: m.id, messages, temperature: opts.json ? 0 : 0.2,
      max_completion_tokens: opts.effort && opts.effort !== "low" ? 4000 : 900,
      ...(m.effort ? { reasoning_effort: opts.effort || "low", include_reasoning: false } : {}),
      ...(m.extra || {}),
      ...(opts.json ? { response_format: { type: "json_object" } } : {})
    };
    let r;
    try {
      r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.effort === "high" ? 30000 : 15000) // jamais bloqué indéfiniment
      });
    } catch (e) { errors.push(`${m.id} ${e.name === "TimeoutError" ? "trop lent" : "réseau"}`); continue; }
    if (r.status === 401) throw new Error("Clé Groq invalide (HTTP 401)");
    if (r.status === 429) {
      const wait = parseFloat(r.headers.get("retry-after")) || 20;
      groqCooldown.set(m.id, Date.now() + Math.min(wait, 120) * 1000);
    }
    if (!r.ok) { errors.push(`${m.id} HTTP ${r.status}`); continue; } // quota atteint → modèle suivant
    const j = await r.json().catch(() => null);
    const out = j?.choices?.[0]?.message?.content;
    if (out && out.trim()) return out;
    errors.push(`${m.id} réponse vide`);
  }
  throw new Error(`Groq : ${errors.join(", ")}`);
}

async function callGemini(messages, key, opts = {}) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: messages[0].content }] },
        contents: [{ role: "user", parts: [{ text: messages[1].content }] }],
        generationConfig: { temperature: opts.json ? 0 : 0.2, ...(opts.json ? { responseMimeType: "application/json" } : {}) }
      }),
      signal: AbortSignal.timeout(30000)
    }
  );
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
  const j = await r.json();
  return j.candidates?.[0]?.content?.parts?.map(p => p.text).join("");
}

// Envoie des messages au fournisseur choisi, avec les autres en secours.
async function complete(messages, opts = {}) {
  let { provider, groqKey = "", geminiKey = "" } = await chrome.storage.sync.get(["provider", "groqKey", "geminiKey"]);
  provider = provider || (groqKey ? "groq" : "pollinations");
  const chain = [];
  const add = p => { if (!chain.includes(p)) chain.push(p); };
  add(provider);
  if (groqKey) add("groq");
  if (geminiKey) add("gemini");
  add("pollinations");

  const errors = [];
  for (const p of chain) {
    try {
      let out;
      if (p === "groq" && groqKey) out = await callGroq(messages, groqKey, opts);
      else if (p === "gemini" && geminiKey) out = await callGemini(messages, geminiKey, opts);
      else if (p === "pollinations") out = await callPollinations(messages, opts);
      else continue;
      if (out && out.trim()) return out.trim();
    } catch (e) {
      errors.push(e.message);
    }
  }
  throw new Error(errors.join(" · ") || "Aucune réponse de l'IA.");
}

// Remplace chaque mot cité dans « 👉 Clique sur « … » » par le mot cliquable exact de la page
// (ex. « appel » → « d'appel », « rangés » → « rangés. »).
function fixAction(text, mots) {
  if (!mots?.length) return text;
  const clean = w => norm(w).replace(/^(d|l|j|m|n|s|t|c|qu) /, "");
  return text.replace(/^(.*👉[^\n]*)$/m, line => line.replace(/«\s*([^»]+?)\s*»/g, (all, w) => {
    if (/il n.?y a pas de faute/i.test(w)) return all;
    const exact = mots.find(m => norm(m) === norm(w));
    const loose = exact || mots.find(m => clean(m) === clean(w)) || mots.find(m => norm(m).includes(norm(w)));
    return loose ? `« ${loose.replace(/[.,;:!?…]+$/, "")} »` : all;
  }));
}

async function ask(ex) {
  try {
    if (ex.kind === "glisser") return await askDragDrop(ex);
    if (ex.kind === "dictee") return await askDictee(ex);
    const text = await complete([{ role: "system", content: SYSTEM }, { role: "user", content: buildUser(ex) }]);
    return { ok: true, text: fixAction(text, ex.mots) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ---------- Cliquer / Déposer : classement fiable en plusieurs passes ----------
const DD_SYSTEM = `Tu es un correcteur expert en grammaire et orthographe françaises (niveau Bescherelle / Grevisse).
Tu classes des étiquettes dans des catégories pour un exercice Projet Voltaire. La justesse est la priorité absolue.
Pour CHAQUE étiquette, applique un test concret et explicite dans ta tête (ex. genre : « un X » / « une X » et vérifier dans le dictionnaire ; nature : remplacer par un autre mot ; accord : mettre au pluriel / au féminin), en te méfiant des pièges classiques (ex. « espèce », « orbite », « éloge », « pétale », « oasis », « emploi », « astérisque », « effluve »…).
IMPORTANT : en grammaire, presque tout nom a un pluriel écrit, même abstrait ou indénombrable (une faim → des faims, le pain → des pains). Quand la catégorie parle d'orthographe (pluriel, féminin, terminaison), raisonne sur la FORME ÉCRITE du mot, jamais sur le sens.
MOTS À DOUBLE SENS : certains noms changent de genre ou de pluriel selon le sens (un/une livre, mode, tour, poste, vase, moule, manche, voile, somme, mémoire, critique, page, solde, physique, aide, garde, crêpe ; des lieux/lieus, aïeux/aïeuls, cieux/ciels, idéaux/idéals, travaux/travails). Pour eux, choisis le sens indiqué par la phrase, la consigne ou le rappel de règle du site ; sans indice, prends le sens le plus courant.
Si une étiquette contient un mot souligné, c'est CE mot qu'il faut analyser dans la phrase.
Tu réponds UNIQUEMENT en JSON valide, sans texte autour.`;

const DD_FORMAT = `Format JSON exact :
{"categories":[{"nom":"<nom exact de la catégorie>","elements":["<étiquette>", "..."]}],"pourquoi":"<UNE phrase simple, 20 mots max, qui justifie le classement avec les étiquettes MÊMES (ex. On dit un musée mais une pitié, une difficulté). Jamais de règle générale, de « en général » ni d'exception inventée>","exemple":"<une autre phrase courte et parfaitement correcte avec une des étiquettes>"}
Règles : chaque étiquette apparaît exactement une fois ; garde l'orthographe exacte des étiquettes et des catégories ; garde l'ordre des catégories donné.`;

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function parseJSON(text) {
  try { return JSON.parse(text); } catch {}
  const m = String(text).match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// Vérifie que la proposition est complète et cohérente ; renvoie la liste des problèmes.
function checkPlacement(data, labels, cats) {
  const issues = [];
  if (!data || !Array.isArray(data.categories) || !data.categories.length) return ["format invalide"];
  const seen = new Map();
  for (const c of data.categories) {
    if (cats.length && !cats.some(k => norm(k) === norm(c.nom))) issues.push(`catégorie inconnue « ${c.nom} »`);
    for (const e of c.elements || []) seen.set(norm(e), (seen.get(norm(e)) || 0) + 1);
  }
  for (const l of labels) {
    const n = seen.get(norm(l)) || 0;
    if (n === 0) issues.push(`étiquette oubliée « ${l} »`);
    if (n > 1) issues.push(`étiquette placée ${n} fois « ${l} »`);
  }
  return issues;
}

const placementOf = data => {
  const m = new Map();
  for (const c of data?.categories || []) for (const e of c.elements || []) m.set(norm(e), norm(c.nom));
  return m;
};

// Pronoms me, te, se, nous, vous : COD ou COI selon le verbe. Indices donnés à l'IA (elle s'y trompait).
const AMBIG_PRON = ["me", "m", "te", "t", "se", "s", "nous", "vous"];
const DETS = "un une des le la les l du au aux mon ton son ma ta sa mes tes ses notre votre nos vos leur leurs ce cet cette ces".split(" ");
const AUXS = "a as ai avons avez ont avait avais avaient aurait aurais auront aura est es suis sommes etes sont etait etaient sera".split(" ");
const COI_VERBS = /^(parl|telephon|plai|plu|conv|ressembl|souri|nui|obe|ment|succed|appart|repond|ecri|dit|dis|dir|donn|envoi|envoy|offr|offert|pret|montr|apport|demand|expliqu|racont|propos|confi|rend|rendu|achet|prepar|serv)/;
const COD_VERBS = /^(attend|regard|voi|voy|vu|aim|ador|appel|aid|cherch|connai|connu|ecout|invit|rencontr|accompagn|felicit|rassur|inquiet|emmen|amen|accueill|admir|detest|remerci|reveill|comprend|compris|entend|trouv|suiv|suivi|previen|previen|averti|aver|conduis|conduit|chass|bless|soign|rejoin|rejoint|croi|cru|surpren|surpris|interrog|appel)/;
function pronounHint(label, words) {
  if (!words || words.length !== 1) return "";
  const p = norm(words[0].replace(/['’]$/, ""));
  if (!AMBIG_PRON.includes(p)) return "";
  // Mots en minuscules AVEC accents (« là » n'est pas « la ») ; norm() seulement pour comparer.
  const raw = label.toLowerCase().replace(/['’]/g, "' ").split(/[\s\u2010-\u2015-]+/).map(t => t.replace(/^[«"(]+|[»".,;:!?)…]+$/g, "")).filter(Boolean);
  const toks = raw.map(t => norm(t.replace(/'$/, "")));
  const i = toks.indexOf(p);
  if (i < 0) return "";
  let j = i + 1;
  if (j < toks.length && AUXS.includes(toks[j])) j++;        // temps composé : on prend le participe
  const verbRaw = raw[j] || "", verb = toks[j] || "";
  const after = raw.slice(j + 1, j + 4);
  const k = after.findIndex(t => DETS.includes(t.replace(/'$/, "")) && t !== "là");
  if (k >= 0 && k + 1 < after.length + 1 && !after.slice(0, k).some(t => /^(à|a|de|d'|pour|avec|dans|en|sur|chez|par|vers|depuis|pendant|sans)$/.test(t))) {
    return `le verbe « ${verbRaw} » a déjà un COD (« ${after.slice(k).join(" ").replace(/' /g, "'")} ») : « ${words[0]} » = à + quelqu'un → COI`;
  }
  if (COI_VERBS.test(verb) && !COD_VERBS.test(verb)) return `on dit « ${verbRaw} À quelqu'un » : « ${words[0]} » → COI`;
  if (COD_VERBS.test(verb)) return `on dit « ${verbRaw} quelqu'un » (sans « à ») : « ${words[0]} » → COD`;
  return `fais le test : remplace « ${words[0]} » par « à quelqu'un » (COI) ou « quelqu'un » (COD) après « ${verb} »`;
}

function describe(ex) {
  const labels = ex.etiquettes || [], cats = ex.categories || [];
  const hints = /\bCOD\b/.test(cats.join(" ")) && /\bCOI\b/.test(cats.join(" "))
    ? labels.map(l => { const h = pronounHint(l, ex.soulignes?.[l]); return h ? `- « ${l} » : ${h}` : ""; }).filter(Boolean) : [];
  return [
    `Consigne : ${ex.consigne}`,
    labels.length ? `Étiquettes à classer (${labels.length}) : ${labels.map(l => `« ${l} »${ex.soulignes?.[l]?.length ? ` (mot souligné : « ${ex.soulignes[l].join(" » « ")} »)` : ""}`).join(", ")}` : `Contenu brut (étiquettes puis catégories) :\n${ex.contenu}`,
    cats.length ? `Catégories (dans l'ordre) : ${cats.map(c => `« ${c} »`).join(", ")}` : "",
    hints.length ? `Indices de grammaire (fiables) :\n${hints.join("\n")}` : "",
    ex.coupDePouce ? `Rappel de règle affiché par le site :\n${ex.coupDePouce.slice(0, 700)}` : ""
  ].filter(Boolean).join("\n\n");
}

// ---------- Règles sûres (sans IA : instantané et sans erreur) ----------
// Pluriel écrit d'un nom (règles + exceptions du Bescherelle). Pour un nom composé, on regarde le dernier mot.
const PL_EXC = {
  x: ["bijou", "caillou", "chou", "genou", "hibou", "joujou", "pou", "ripou",
      "bail", "corail", "email", "soupirail", "travail", "vantail", "vitrail", "fermail", "ventail"],
  s: ["bleu", "pneu", "emeu", "enfeu", "landau", "sarrau", "restau", "pneu",
      "bal", "carnaval", "chacal", "festival", "recital", "regal", "cal", "narval", "ceremonial", "choral",
      "pal", "santal", "serval", "aval", "cantal", "etal"]
};
const PL_IRR = { oeil: "yeux", ciel: "cieux", aieul: "aïeux", monsieur: "messieurs", madame: "mesdames", mademoiselle: "mesdemoiselles", bonhomme: "bonshommes" };
// Mots à double pluriel selon le sens : on ne tranche que si le coup de pouce du site le dit.
const PL_AMBIG = ["ideal", "aieul", "val", "ail"]; // « lieu » seul = l'endroit → des lieux ; « Lieu (poisson) » → des lieus
const DASH = /[\s\-\u2010-\u2015]/; // tirets du site : « Démonte‑pneu » utilise U+2011
const key1 = w => norm(String(w).replace(/œ/g, "oe").replace(/Œ/g, "Oe").replace(/æ/g, "ae").replace(/Æ/g, "Ae")).replace(/ /g, "");

// Exceptions lues dans le coup de pouce du site : « bal(s) », « bijou(x) », « cheval/chevaux ».
// Sens précis : « Lieu (poisson) » → des lieus ; « Aïeul (grand-père) » → des aïeuls…
const PL_SENSE = { "lieu|poisson": "lieus", "aieul|grand": "aïeuls", "ciel|peint": "ciels", "ciel|lit": "ciels", "oeil|bœuf": "œils", "oeil|boeuf": "œils", "travail|cheval": "travails", "ail|plante": "ails" };
function hintsFrom(text = "") {
  const h = new Map();
  for (const m of text.matchAll(/([A-Za-zÀ-ÿœæ'\-\u2010-\u2015]+)\((s|x)\)(\s*\([^)]*\))?/g)) {
    if (m[3]) { h.set(key1(m[1]) + "|" + key1(m[3]), m[1] + m[2]); continue; } // « lieu(s) (le poisson) » : seulement pour ce sens
    h.set(key1(m[1]), m[1] + m[2]);
  }
  for (const m of text.matchAll(/([A-Za-zÀ-ÿœæ'-]+)\s*\/\s*([A-Za-zÀ-ÿœæ'-]+)/g)) h.set(key1(m[1]), m[2]);
  return h;
}

// Renvoie le pluriel, ou null si le mot est ambigu et que rien ne permet de trancher.
function pluriel(word, hints = new Map()) {
  let w = String(word).trim();
  // Précision entre parenthèses (« Lieu (poisson) ») : on choisit le pluriel de CE sens.
  const pm = w.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (pm) {
    w = pm[1].trim();
    const k = key1(w.split(DASH).pop()), q = key1(pm[2]);
    for (const [hk, hv] of hints) if (hk.startsWith(k + "|") && (hk.includes(q) || q.includes(hk.split("|")[1]))) return hv;
    for (const [sk, sv] of Object.entries(PL_SENSE)) { const [sw, sq] = sk.split("|"); if (sw === k && q.includes(key1(sq))) return sv; }
  }
  const last = w.split(DASH).pop();
  const pre = w.slice(0, w.length - last.length);
  const k = key1(last);
  if (hints.has(k)) return pre + hints.get(k).toLowerCase().replace(/^./, c => last[0] === last[0].toUpperCase() ? c.toUpperCase() : c);
  if (PL_AMBIG.includes(k)) return null;
  if (PL_IRR[k]) return pre + PL_IRR[k];
  if (/[sxz]$/.test(k)) return w;
  if (PL_EXC.s.includes(k)) return w + "s";
  if (PL_EXC.x.includes(k)) return /ail$/.test(k) ? w.replace(/ail$/i, "aux") : w + "x";
  if (/(eau|au|eu)$/.test(k)) return w + "x";
  if (/al$/.test(k)) return w.replace(/al$/i, "aux");
  return w + "s";
}

// Classement « pluriel » : catégories du type « Pluriel en -S / -X / -AUX », « ne changent pas », « changent (S ou X) ».
function rulePluriel(labels, cats, cdp) {
  if (!cats.some(c => /pluriel/i.test(c))) return null;
  const types = cats.map(c => {
    if (/ne change\w* pas|invariable|m[êe]me forme|identique/i.test(c)) return { t: "inv" };
    const m = String(c).match(/en\s*[-\u2010-\u2015]\s*([a-zàâéèêîôûç]+)\b/i);
    if (m && !/\bou\s+[xs]\b/i.test(c)) return { t: "end", e: key1(m[1]) };
    if (/change/i.test(c)) return { t: "chg" };
    return null;
  });
  if (types.some(t => !t)) return null;
  const hints = hintsFrom(cdp);
  const plur = labels.map(l => pluriel(l, hints));
  if (plur.some(p => !p)) return null;
  const hasInv = types.some(t => t.t === "inv");
  if (hasInv && labels.some(l => DASH.test(l.trim()))) return null; // noms composés : trop de cas particuliers
  const where = labels.map((l, i) => {
    const p = key1(plur[i]), inv = p === key1(l);
    if (inv && hasInv) return types.findIndex(t => t.t === "inv");
    const ends = types.map((t, j) => [t, j]).filter(([t]) => t.t === "end" && p.endsWith(t.e)).sort((a, b) => b[0].e.length - a[0].e.length);
    if (ends.length) return ends[0][1];
    if (!inv) { const j = types.findIndex(t => t.t === "chg"); if (j >= 0) return j; }
    return -1;
  });
  if (where.includes(-1)) return null;
  const groups = cats.map((_, i) => labels.filter((_, j) => where[j] === i));
  const say = (g, i) => {
    const words = g.slice(0, 3).map(l => "des " + plur[labels.indexOf(l)].toLowerCase());
    return words.join(", ") + (types[i].t === "inv" ? " (pas de changement)" : "");
  };
  return {
    categories: cats.map((nom, i) => ({ nom, elements: groups[i] })),
    pourquoi: "On écrit " + groups.map((g, i) => g.length ? say(g, i) : "").filter(Boolean).join(" ; ") + ".",
    exemple: "un rideau → des rideaux ; un pneu → des pneus ; un bijou → des bijoux ; un cheval → des chevaux ; un gaz → des gaz."
  };
}

// COD / COI d'un pronom souligné : le, la, l', les = toujours COD ; lui, leur, y = toujours COI.
const PRON_COD = ["le", "la", "l", "les"], PRON_COI = ["lui", "leur", "y"];
function ruleCodCoi(labels, cats, soulignes) {
  if (cats.length !== 2) return null;
  const iCod = cats.findIndex(c => /\bCOD\b/.test(c)), iCoi = cats.findIndex(c => /\bCOI\b/.test(c));
  if (iCod < 0 || iCoi < 0 || iCod === iCoi) return null;
  const pron = labels.map(l => {
    const w = soulignes?.[l];
    if (!w || w.length !== 1) return null;
    return key1(w[0].replace(/['’]$/, ""));
  });
  if (pron.some(p => !p || ![...PRON_COD, ...PRON_COI].includes(p))) return null;
  const cod = labels.filter((_, i) => PRON_COD.includes(pron[i])), coi = labels.filter((_, i) => PRON_COI.includes(pron[i]));
  const q = arr => [...new Set(arr)].map(p => `« ${p === "l" ? "l'" : p} »`).join(", ");
  const parts = [];
  if (cod.length) parts.push(`${q(pron.filter((p, i) => PRON_COD.includes(p)))} remplace${cod.length > 1 ? "nt" : ""} un complément sans préposition : COD`);
  if (coi.length) parts.push(`${q(pron.filter((p, i) => PRON_COI.includes(p)))} remplace${coi.length > 1 ? "nt" : ""} un complément introduit par « à » : COI`);
  const categories = [];
  categories[iCod] = { nom: cats[iCod], elements: cod };
  categories[iCoi] = { nom: cats[iCoi], elements: coi };
  return {
    categories,
    pourquoi: parts.join(" ; ") + ".",
    exemple: "Je **les** regarde (regarder quelqu'un → COD). Je **lui** parle (parler à quelqu'un → COI)."
  };
}

// Auxiliaire être / avoir : le mot souligné est une forme conjuguée de l'un ou de l'autre.
const AUX_ETRE = "suis es est sommes etes sont etais etait etions etiez etaient fus fut fumes futes furent serai seras sera serons serez seront serais serait serions seriez seraient sois soit soyons soyez soient fusse fusses fussions fussiez fussent etant".split(" ");
const AUX_AVOIR = "ai as a avons avez ont avais avait avions aviez avaient eus eut eumes eutes eurent aurai auras aura aurons aurez auront aurais aurait aurions auriez auraient aie aies ait ayons ayez aient eusse eusses eussions eussiez eussent ayant".split(" ");
function ruleAuxiliaire(labels, cats, soulignes) {
  if (cats.length !== 2) return null;
  const iE = cats.findIndex(c => /\betre\b/.test(norm(c))), iA = cats.findIndex(c => /\bavoir\b/.test(norm(c)));
  if (iE < 0 || iA < 0 || iE === iA) return null;
  const forms = labels.map(l => {
    const w = soulignes?.[l];
    if (!w || w.length !== 1) return null;
    return key1(w[0].split(/['’]/).pop());
  });
  if (forms.some(f => !f || AUX_ETRE.includes(f) === AUX_AVOIR.includes(f))) return null;
  const etre = labels.filter((_, i) => AUX_ETRE.includes(forms[i])), avoir = labels.filter((_, i) => AUX_AVOIR.includes(forms[i]));
  const show = (arr, test) => [...new Set(soulignes && labels.filter((l, i) => test(forms[i])).map(l => soulignes[l][0]))].map(w => `« ${w} »`).join(", ");
  const parts = [];
  if (etre.length) parts.push(`${show(etre, f => AUX_ETRE.includes(f))} : verbe être conjugué`);
  if (avoir.length) parts.push(`${show(avoir, f => AUX_AVOIR.includes(f))} : verbe avoir conjugué`);
  const categories = [];
  categories[iE] = { nom: cats[iE], elements: etre };
  categories[iA] = { nom: cats[iA], elements: avoir };
  return {
    categories,
    pourquoi: parts.join(" ; ") + ".",
    exemple: "Elles **sont** parties → « être parti » : auxiliaire être. Nous **avons** donné → « avoir donné » : auxiliaire avoir."
  };
}

function ruleBased(ex) {
  const labels = ex.etiquettes || [], cats = ex.categories || [];
  if (labels.length < 1 || cats.length < 2) return null;
  for (const r of [rulePluriel, ruleCodCoi, ruleAuxiliaire]) {
    const d = r === rulePluriel ? r(labels, cats, ex.coupDePouce || "") : r(labels, cats, ex.soulignes);
    if (d) { d.verifie = true; d.regle = true; return d; }
  }
  return null;
}

async function askDragDrop(ex) {
  const sure = ruleBased(ex);
  if (sure) return { ok: true, text: JSON.stringify({ dragdrop: sure }) };
  const labels = ex.etiquettes || [], cats = ex.categories || [];
  const base = describe(ex);
  const run = async (prompt, effort) => {
    try {
      return parseJSON(await complete([{ role: "system", content: DD_SYSTEM }, { role: "user", content: prompt }], { json: true, effort }));
    } catch { return null; }
  };
  const valid = d => d && !checkPlacement(d, labels, cats).length;

  // Passes 1 et 2 EN PARALLÈLE (plus rapide) et indépendantes : deux méthodes différentes.
  const [a, b] = await Promise.all([
    run(`${base}\n\n${DD_FORMAT}`, "medium"),
    run(`${base}

Méthode imposée : traite les étiquettes UNE PAR UNE. Pour chacune, écris mentalement le test (ex. « un … » / « une … », « des … », remplacement) et vérifie l'usage correct en français standard, sans te fier à l'intuition ni à la terminaison du mot.
${DD_FORMAT}`, "medium")
  ]);

  let final, verified = false;
  if (valid(a) && valid(b)) {
    const pa = placementOf(a), pb = placementOf(b);
    const disputed = labels.filter(l => pa.get(norm(l)) !== pb.get(norm(l)));
    if (!disputed.length) {
      final = a; verified = true; // les deux passes indépendantes sont d'accord
    } else {
      // Passe 3 (seulement si désaccord) : arbitrage approfondi sur les étiquettes contestées.
      const c = await run(`${base}

Deux correcteurs indépendants ne sont pas d'accord sur : ${disputed.map(l => `« ${l} » (${pa.get(norm(l))} ou ${pb.get(norm(l))} ?)`).join(", ")}.
Pour chacune, fais le test le plus fiable possible et tranche avec certitude. Classe ensuite TOUTES les étiquettes.
${DD_FORMAT}`, "high");
      if (valid(c)) {
        const pc = placementOf(c);
        // Vote à la majorité sur chaque étiquette ; l'arbitre décide en cas d'égalité.
        const vote = new Map(labels.map(l => {
          const k = norm(l), v = [pa.get(k), pb.get(k), pc.get(k)];
          return [k, v.find(x => v.filter(y => y === x).length >= 2) || pc.get(k)];
        }));
        final = { ...c, categories: c.categories.map(cat => ({ nom: cat.nom, elements: labels.filter(l => vote.get(norm(l)) === norm(cat.nom)) })) };
        verified = true;
      } else final = a;
    }
  } else {
    final = valid(a) ? a : valid(b) ? b : (a || b);
  }

  if (!final || !Array.isArray(final.categories)) throw new Error("Classement impossible à lire, réessaie.");
  // Remet les noms de catégories exacts de la page et l'ordre d'origine.
  if (cats.length) {
    final.categories = cats.map(nom => {
      const c = final.categories.find(x => norm(x.nom) === norm(nom));
      return { nom, elements: c?.elements || [] };
    });
  }
  // Remet aussi le texte EXACT de chaque étiquette (l'IA ajoute parfois des « », des guillemets ou change un tiret) :
  // indispensable pour que le mode auto retrouve l'étiquette sur la page.
  if (labels.length) {
    for (const c of final.categories) {
      c.elements = (c.elements || []).map(e => labels.find(l => norm(l) === norm(e)) || e);
    }
  }
  final.verifie = verified;
  return { ok: true, text: JSON.stringify({ dragdrop: final }) };
}

// ---------- Cache persistant des réponses ----------
// Projet Voltaire repose souvent les mêmes questions : une réponse déjà obtenue revient instantanément
// (même après un rechargement) et ne consomme pas de quota.
const CACHE_KEY = "vcCache12", CACHE_MAX = 400;
// Les anciens caches peuvent contenir des réponses fausses (ancienne logique) : on les efface.
chrome.storage.local.remove(["vcCache", "vcCache2", "vcCache3", "vcCache4", "vcCache5", "vcCache6", "vcCache7", "vcCache8", "vcCache9", "vcCache10", "vcCache11"]).catch(() => {});
let memCache = null;
const pending = new Map(); // évite deux requêtes simultanées pour la même question

async function loadCache() {
  if (!memCache) memCache = (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY] || {};
  return memCache;
}
async function saveCache(key, text) {
  const c = await loadCache();
  c[key] = { text, t: Date.now() };
  const keys = Object.keys(c);
  if (keys.length > CACHE_MAX) keys.sort((x, y) => c[x].t - c[y].t).slice(0, keys.length - CACHE_MAX).forEach(k => delete c[k]);
  chrome.storage.local.set({ [CACHE_KEY]: c }).catch(() => {});
}

async function askCached(ex, key) {
  if (key) {
    const hit = (await loadCache())[key];
    if (hit) return { ok: true, text: hit.text, cached: true };
    if (pending.has(key)) return pending.get(key);
  }
  const p = ask(ex).then(res => {
    if (key && res.ok) saveCache(key, res.text);
    return res;
  }).finally(() => key && pending.delete(key));
  if (key) pending.set(key, p);
  return p;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "vc-ask") {
    askCached(msg.exercise, msg.key).then(sendResponse);
    return true; // réponse asynchrone
  }
  if (msg?.type === "vc-test-key") {
    const t0 = Date.now();
    callGroq([{ role: "user", content: "Le mot « abeille » est-il masculin ou féminin ? Réponds en un mot." }], msg.key, { effort: "low" })
      .then(text => sendResponse({ ok: true, text: text.trim(), ms: Date.now() - t0 }))
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
});


// ---------- Dictée (« Écoutez la phrase et écrivez les mots manquants ») ----------
// 1) Transcription de l'audio du site par Whisper (Groq), 2) alignement avec la phrase à trous,
// 3) vérification de l'orthographe en contexte (homophones : c'est tout l'enjeu de l'exercice).
async function transcribe(url, key) {
  const audio = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!audio.ok) throw new Error(`Audio introuvable (HTTP ${audio.status})`);
  const blob = await audio.blob();
  for (const model of ["whisper-large-v3", "whisper-large-v3-turbo"]) {
    const fd = new FormData();
    fd.append("file", blob, "phrase.mp3");
    fd.append("model", model);
    fd.append("language", "fr");
    fd.append("temperature", "0");
    fd.append("response_format", "json");
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body: fd, signal: AbortSignal.timeout(20000)
    }).catch(() => null);
    if (r?.status === 401) throw new Error("Clé Groq invalide (HTTP 401)");
    if (!r?.ok) continue;
    const j = await r.json().catch(() => null);
    if (j?.text?.trim()) return j.text.trim();
  }
  throw new Error("Transcription de l'audio impossible pour le moment.");
}

// Mots entendus à la place de chaque « ___ » du modèle.
function fillBlanks(template, heard) {
  const P = template.split(/\s+/).filter(Boolean);
  const T = heard.split(/\s+/).filter(Boolean);
  const k = w => norm(w).replace(/ /g, "");
  const out = [];
  let j = 0;
  for (let i = 0; i < P.length; i++) {
    if (P[i] !== "___") {
      const at = T.findIndex((w, x) => x >= j && x <= j + 2 && k(w) === k(P[i]));
      if (at >= 0) j = at + 1; else if (j < T.length) j++;
      continue;
    }
    const next = P.slice(i + 1).find(w => w !== "___");
    let end = next ? T.findIndex((w, x) => x > j && k(w) === k(next)) : T.length;
    if (end < 0) end = Math.min(j + 1, T.length);
    out.push(T.slice(j, end).join(" ").replace(/[.,;:!?…]+$/, ""));
    j = end;
  }
  return out;
}

async function askDictee(ex) {
  const { groqKey = "" } = await chrome.storage.sync.get("groqKey");
  if (!groqKey) throw new Error("Question audio : il faut une clé Groq (gratuite) pour transcrire la phrase.");
  if (!ex.audio) throw new Error("Audio de la question introuvable : actualise la page.");
  const heard = await transcribe(ex.audio, groqKey);
  const guess = fillBlanks(ex.contenu, heard);
  const n = (ex.contenu.match(/___/g) || []).length;
  let words = guess, why = "";
  try {
    const out = await callGroq([
      { role: "system", content: "Tu es un correcteur expert en orthographe française. Tu réponds UNIQUEMENT en JSON valide." },
      { role: "user", content: `Phrase à trous (Projet Voltaire, dictée) : « ${ex.contenu} »
Transcription automatique de l'audio (orthographe pas toujours fiable) : « ${heard} »
Mots entendus pour les trous (dans l'ordre) : ${JSON.stringify(guess)}
Donne pour chacun des ${n} trous le ou les mots EXACTEMENT comme ils doivent s'écrire dans cette phrase (accords, homophones, conjugaison), sans rien changer au son entendu.
Format : {"mots":["..."],"pourquoi":"<une phrase courte, 20 mots max, qui justifie l'orthographe>"}` }
    ], groqKey, { json: true, effort: "medium" });
    const j = JSON.parse(out);
    if (Array.isArray(j.mots) && j.mots.length === n && j.mots.every(m => typeof m === "string" && m.trim())) words = j.mots.map(m => m.trim());
    why = String(j.pourquoi || "").trim();
  } catch {}
  if (words.length !== n || words.some(w => !w)) throw new Error(`Audio compris : « ${heard} », mais je n'arrive pas à placer les mots manquants.`);
  const text = `👉 Écris ${words.map(w => `« ${w} »`).join(" puis ")}\n**Pourquoi :** ${why || "c'est le mot prononcé dans l'audio."}\nEntendu : « ${heard} »`;
  return { ok: true, text };
}
