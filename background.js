// Voltaire Coach — service worker : appelle l'IA (Pollinations gratuit, ou Groq/Gemini si une clé est fournie).

const SYSTEM = `Tu es un professeur de français bienveillant et rigoureux qui aide un élève sur un exercice Projet Voltaire (orthographe, grammaire, conjugaison, accords).
Tu reçois le type d'exercice, la consigne, le contenu extrait de la page et parfois le « coup de pouce » (rappel de règle) affiché par le site.
Réfléchis soigneusement avant de répondre : vérifie chaque mot (accords, homophones, conjugaison, participes passés, ponctuation).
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
async function callGroq(messages, key, opts = {}) {
  const errors = [];
  for (const m of GROQ_MODELS) {
    const body = {
      model: m.id, messages, temperature: opts.json ? 0 : 0.2,
      max_completion_tokens: opts.effort && opts.effort !== "low" ? 4000 : 900,
      ...(m.effort ? { reasoning_effort: opts.effort || "low", include_reasoning: false } : {}),
      ...(m.extra || {}),
      ...(opts.json ? { response_format: { type: "json_object" } } : {})
    };
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body)
    });
    if (r.status === 401) throw new Error("Clé Groq invalide (HTTP 401)");
    if (!r.ok) { errors.push(`${m.id} HTTP ${r.status}`); continue; } // quota atteint → modèle suivant
    const j = await r.json();
    const out = j.choices?.[0]?.message?.content;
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
      })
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

function describe(ex) {
  const labels = ex.etiquettes || [], cats = ex.categories || [];
  return [
    `Consigne : ${ex.consigne}`,
    labels.length ? `Étiquettes à classer (${labels.length}) : ${labels.map(l => `« ${l} »`).join(", ")}` : `Contenu brut (étiquettes puis catégories) :\n${ex.contenu}`,
    cats.length ? `Catégories (dans l'ordre) : ${cats.map(c => `« ${c} »`).join(", ")}` : "",
    ex.coupDePouce ? `Rappel de règle affiché par le site :\n${ex.coupDePouce.slice(0, 700)}` : ""
  ].filter(Boolean).join("\n\n");
}

// Règles d'orthographe 100 % sûres : appliquées sans IA (instantané et sans erreur).
const RULES = [
  {
    // « Noms qui ne changent pas au pluriel » / « Noms qui changent au pluriel (S ou X) »
    // Seuls les noms terminés par -s, -x ou -z ne changent pas (un gaz → des gaz ; une faim → des faims).
    match: (cats) => {
      const same = cats.find(c => /ne change\w* pas/i.test(c));
      const diff = cats.find(c => c !== same && /change/i.test(c) && /pluriel/i.test(c));
      return cats.length === 2 && same && diff && /pluriel/i.test(same) ? { same, diff } : null;
    },
    solve: (labels, { same, diff }) => ({
      categories: [
        { nom: same, elements: labels.filter(l => /[sxz]$/i.test(l.trim())) },
        { nom: diff, elements: labels.filter(l => !/[sxz]$/i.test(l.trim())) }
      ],
      pourquoi: "Les noms finis par -s, -x ou -z ne changent pas au pluriel ; les autres prennent un s ou un x.",
      exemple: "un gaz → des gaz ; une faim → des faims ; un dîner → des dîners."
    })
  },
  {
    // « Pluriel en -S » / « Pluriel en -X » (/ « -AUX »…) : on écrit le pluriel de chaque nom.
    match: (cats) => {
      const ends = cats.map(c => (String(c).match(/en\s*[-–—]\s*([a-zàâéèêîôûç]+)/i) || [])[1]);
      return cats.length >= 2 && ends.every(Boolean) && cats.some(c => /pluriel/i.test(c)) ? ends.map(e => norm(e)) : null;
    },
    solve: (labels, ends, cats) => {
      const pick = l => {
        const p = norm(pluriel(l)).replace(/ /g, "");
        const hits = ends.map((e, i) => [e, i]).filter(([e]) => p.endsWith(e)).sort((a, b) => b[0].length - a[0].length);
        return hits.length ? hits[0][1] : -1;
      };
      const where = labels.map(pick);
      if (where.includes(-1)) return null;
      const groups = cats.map((c, i) => labels.filter((l, j) => where[j] === i));
      const say = g => g.slice(0, 3).map(l => "des " + pluriel(l).toLowerCase()).join(", ");
      return {
        categories: cats.map((nom, i) => ({ nom, elements: groups[i] })),
        pourquoi: "On écrit " + groups.map((g, i) => g.length ? `${say(g)} (${ends[i]})` : "").filter(Boolean).join(" ; ") + ".",
        exemple: "un rideau → des rideaux ; un pneu → des pneus ; un bijou → des bijoux ; un clou → des clous."
      };
    }
  }
];

// Pluriel écrit d'un nom (règles + exceptions du Bescherelle). Pour un nom composé, on regarde le dernier mot.
const PL_EXC = {
  x: ["bijou", "caillou", "chou", "genou", "hibou", "joujou", "pou", "ripou",
      "bail", "corail", "email", "soupirail", "travail", "vantail", "vitrail", "fermail", "ventail"],
  s: ["bleu", "pneu", "emeu", "enfeu", "landau", "sarrau", "restau", "lieu-poisson",
      "bal", "carnaval", "chacal", "festival", "recital", "regal", "cal", "narval", "cerémonial", "ceremonial", "choral", "pal", "santal", "serval", "aval"]
};
function pluriel(word) {
  const w = String(word).trim();
  const last = w.split(/[-\s]/).pop();
  const k = norm(last).replace(/ /g, "");
  const IRR = { oeil: "yeux", ciel: "cieux", aieul: "aïeux" };
  if (IRR[k]) return w.slice(0, w.length - last.length) + IRR[k];
  if (/[sxz]$/.test(k)) return w;
  if (PL_EXC.s.includes(k)) return w + "s";
  if (PL_EXC.x.includes(k)) return /(ail)$/.test(k) ? w.replace(/ail$/i, "aux") : w + "x";
  if (/(eau|au|eu)$/.test(k)) return w + "x";
  if (/al$/.test(k)) return w.replace(/al$/i, "aux");
  return w + "s";
}

function ruleBased(labels, cats) {
  if (!labels.length || !cats.length) return null;
  for (const [i, r] of RULES.entries()) {
    const m = r.match(cats);
    if (!m) continue;
    const d = r.solve(labels, m, cats);
    if (!d) continue;
    if (i === 0) {
      const ex = labels.filter(l => /[sxz]$/i.test(l.trim())).slice(0, 2);
      const other = labels.filter(l => !/[sxz]$/i.test(l.trim())).slice(0, 2);
      if (ex.length && other.length) d.pourquoi = `« ${ex.join(" », « ")} » finissent déjà par -s, -x ou -z, donc ne changent pas ; « ${other.join(" », « ")} » prennent un s ou un x.`;
    }
    d.verifie = true;
    return d;
  }
  return null;
}

async function askDragDrop(ex) {
  const sure = ruleBased(ex.etiquettes || [], ex.categories || []);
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
  final.verifie = verified;
  return { ok: true, text: JSON.stringify({ dragdrop: final }) };
}

// ---------- Cache persistant des réponses ----------
// Projet Voltaire repose souvent les mêmes questions : une réponse déjà obtenue revient instantanément
// (même après un rechargement) et ne consomme pas de quota.
const CACHE_KEY = "vcCache7", CACHE_MAX = 400;
// Les anciens caches peuvent contenir des réponses fausses (ancienne logique) : on les efface.
chrome.storage.local.remove(["vcCache", "vcCache2", "vcCache3", "vcCache4", "vcCache5", "vcCache6"]).catch(() => {});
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
