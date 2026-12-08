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
**👉 Clique sur « MOT »**   (rien d'autre sur cette ligne : ni correction, ni parenthèse)
ou
**👉 Clique sur « Il n'y a pas de faute »**
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum, mots de tous les jours, pas de jargon inutile).
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte (pas celle de l'exercice) qui illustre la même règle, avec le mot concerné en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  glisser: {
    desc: `Exercice « Cliquer / Déposer » : l'élève doit placer chaque étiquette dans la bonne catégorie (les catégories sont en général les dernières lignes du contenu).`,
    answer: `Commence par **👉 Classement :** puis une ligne par catégorie sous forme de liste : - **Catégorie** : étiquette 1, étiquette 2…
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum, mots de tous les jours, pas de jargon inutile).
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte (pas celle de l'exercice) qui illustre la même règle, avec le mot concerné en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  trouver: {
    desc: `Exercice « Trouver / Cliquer sur les mots » : l'élève doit cliquer sur tous les mots de la phrase qui correspondent à la consigne (par ex. tous les noms).`,
    answer: `Commence par **👉 Mots à cliquer :** suivi de la liste des mots dans l'ordre de la phrase (ou « aucun »).
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum, mots de tous les jours, pas de jargon inutile).
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte (pas celle de l'exercice) qui illustre la même règle, avec le mot concerné en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  completer: {
    desc: `Exercice à compléter : l'élève doit écrire ou choisir la bonne forme.`,
    answer: `Commence par **👉 Réponse :** suivie de la ou des bonnes formes en gras.
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum, mots de tous les jours, pas de jargon inutile).
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte (pas celle de l'exercice) qui illustre la même règle, avec le mot concerné en gras.
Rien d'autre : pas d'astuce, pas d'introduction, pas de conclusion.`
  },
  autre: {
    desc: `Type d'exercice non reconnu : déduis-le de la consigne.`,
    answer: `Commence par **👉 Réponse :** suivie de la réponse complète en gras.
Puis une ligne qui commence par **Pourquoi :** suivie d'UNE seule phrase très simple (15 mots maximum, mots de tous les jours, pas de jargon inutile).
Puis une ligne qui commence par **Exemple :** suivie d'une AUTRE phrase courte (pas celle de l'exercice) qui illustre la même règle, avec le mot concerné en gras.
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

async function ask(ex) {
  try {
    if (ex.kind === "glisser") return await askDragDrop(ex);
    const text = await complete([{ role: "system", content: SYSTEM }, { role: "user", content: buildUser(ex) }]);
    return { ok: true, text };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ---------- Cliquer / Déposer : classement fiable en plusieurs passes ----------
const DD_SYSTEM = `Tu es un correcteur expert en grammaire et orthographe françaises (niveau Bescherelle / Grevisse).
Tu classes des étiquettes dans des catégories pour un exercice Projet Voltaire. La justesse est la priorité absolue.
Pour CHAQUE étiquette, applique un test concret et explicite dans ta tête (ex. genre : « un X » / « une X » et vérifier dans le dictionnaire ; nature : remplacer par un autre mot ; accord : mettre au pluriel / au féminin), en te méfiant des pièges classiques (ex. « espèce », « orbite », « éloge », « pétale », « oasis », « emploi », « astérisque », « effluve »…).
Tu réponds UNIQUEMENT en JSON valide, sans texte autour.`;

const DD_FORMAT = `Format JSON exact :
{"categories":[{"nom":"<nom exact de la catégorie>","elements":["<étiquette>", "..."]}],"pourquoi":"<UNE phrase très simple, 15 mots max>","exemple":"<une autre phrase courte qui illustre la règle>"}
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

async function askDragDrop(ex) {
  const labels = ex.etiquettes || [], cats = ex.categories || [];
  const base = describe(ex);
  const run = async (prompt, effort) =>
    parseJSON(await complete([{ role: "system", content: DD_SYSTEM }, { role: "user", content: prompt }], { json: true, effort }));

  // Passe 1 : classement réfléchi.
  const first = await run(`${base}\n\n${DD_FORMAT}`, "medium");

  // Passe 2 : double vérification indépendante, étiquette par étiquette.
  const issues1 = checkPlacement(first, labels, cats);
  const second = await run(`${base}

Un premier correcteur propose ce classement :
${JSON.stringify(first?.categories || [])}
${issues1.length ? `Problèmes détectés automatiquement : ${issues1.join(" ; ")}.` : ""}

Vérifie CHAQUE étiquette une par une, indépendamment de cette proposition, avec un test concret. Corrige toute erreur.
Renvoie le classement final complet.
${DD_FORMAT}`, "high");

  const verified = !!second && !checkPlacement(second, labels, cats).length;
  let final = verified ? second : first;

  // Passe 3 (seulement si désaccord) : arbitrage ciblé sur les étiquettes contestées, vote à la majorité.
  if (first && second && final === second) {
    const p1 = placementOf(first), p2 = placementOf(second);
    const disputed = labels.filter(l => p1.get(norm(l)) !== p2.get(norm(l)));
    if (disputed.length) {
      const third = await run(`${base}

Deux correcteurs ne sont pas d'accord sur ces étiquettes : ${disputed.map(l => `« ${l} »`).join(", ")}.
Pour chacune, fais le test le plus fiable et tranche. Classe ensuite TOUTES les étiquettes.
${DD_FORMAT}`, "high");
      if (third && !checkPlacement(third, labels, cats).length) {
        const p3 = placementOf(third);
        // Vote : pour chaque étiquette contestée, la catégorie majoritaire parmi les 3 passes.
        const vote = new Map();
        for (const l of labels) {
          const k = norm(l), votes = [p1.get(k), p2.get(k), p3.get(k)];
          vote.set(k, votes.find(v => votes.filter(x => x === v).length >= 2) || p3.get(k));
        }
        final = {
          ...third,
          categories: third.categories.map(c => ({
            nom: c.nom,
            elements: labels.filter(l => vote.get(norm(l)) === norm(c.nom))
          }))
        };
      }
    }
  }

  if (!final || checkPlacement(final, [], []).length) throw new Error("Classement impossible à lire, réessaie.");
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
const CACHE_KEY = "vcCache4", CACHE_MAX = 400;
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
