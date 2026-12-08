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
**👉 Clique sur « MOT »** (faute → correction : **MOT_CORRIGÉ**)
ou
**👉 Clique sur « Il n'y a pas de faute »**
Puis explique la règle de grammaire en 2-4 phrases, et termine par une astuce pour s'en souvenir.`
  },
  glisser: {
    desc: `Exercice « Cliquer / Déposer » : l'élève doit placer chaque étiquette dans la bonne catégorie (les catégories sont en général les dernières lignes du contenu).`,
    answer: `Donne le classement complet sous forme de liste, une ligne par catégorie : **Catégorie** : étiquette 1, étiquette 2…
Puis explique la règle en 2-4 phrases (justifie les cas pièges), et termine par une astuce pour s'en souvenir.`
  },
  trouver: {
    desc: `Exercice « Trouver / Cliquer sur les mots » : l'élève doit cliquer sur tous les mots de la phrase qui correspondent à la consigne (par ex. tous les noms).`,
    answer: `Commence par **👉 Mots à cliquer :** suivi de la liste des mots dans l'ordre de la phrase (ou « aucun »).
Puis explique en 2-4 phrases comment on les reconnaît (et pourquoi les mots pièges n'en font pas partie), et termine par une astuce.`
  },
  completer: {
    desc: `Exercice à compléter : l'élève doit écrire ou choisir la bonne forme.`,
    answer: `Donne la ou les bonnes formes en gras, puis explique la règle en 2-4 phrases et termine par une astuce.`
  },
  autre: {
    desc: `Type d'exercice non reconnu : déduis-le de la consigne.`,
    answer: `Donne la réponse complète en gras, puis explique la règle en 2-4 phrases et termine par une astuce.`
  }
};

const HINT = {
  hint1: `Donne UN INDICE : rappelle en 2-3 phrases la règle ou la notion utile pour cet exercice, avec un exemple qui n'est PAS tiré de l'exercice.
Interdit : donner la réponse, désigner un mot de l'exercice comme juste ou fautif, ou dire s'il y a une faute.`,
  hint2: `L'élève est encore bloqué. Donne UN INDICE PLUS PRÉCIS : oriente-le vers la partie de l'exercice à examiner et la question à se poser ou le test à faire (ex. remplacer par un autre mot, mettre au féminin, chercher le sujet).
Interdit : donner la réponse finale. Ne répète pas l'indice précédent.`
};

function buildUser(ex, level, previousHints = []) {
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
  if (previousHints.length) parts.push(`Indices déjà donnés :\n${previousHints.map((h, i) => `${i + 1}. ${h}`).join("\n")}`);
  parts.push(`\nTA TÂCHE :\n${level === "answer" ? kind.answer : HINT[level] || HINT.hint2}`);
  return parts.join("\n\n");
}

async function callPollinations(messages, attempt = 0) {
  const r = await fetch("https://text.pollinations.ai/openai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "openai", messages, private: true })
  });
  // Limite gratuite anonyme : 1 réponse / ~45 s par IP → on attend puis on réessaie.
  if ((r.status === 402 || r.status === 429 || r.status === 503) && attempt < 3) {
    let wait = 46;
    try {
      const m = (await r.json())?.error?.message?.match(/after (\d+)s/);
      if (m) wait = Number(m[1]) + 2;
    } catch {}
    await new Promise(res => setTimeout(res, Math.min(wait, 50) * 1000));
    return callPollinations(messages, attempt + 1);
  }
  if (!r.ok) throw new Error(`Pollinations HTTP ${r.status}`);
  const j = await r.json();
  return j.choices?.[0]?.message?.content;
}

// Modèles du plan gratuit Groq (chacun a son propre quota) : le 1er est le plus fiable,
// les suivants prennent le relais s'il est saturé (HTTP 429) ou indisponible.
const GROQ_MODELS = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low", include_reasoning: false } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low", include_reasoning: false } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_format: "hidden" } }
];

async function callGroq(messages, key) {
  const errors = [];
  for (const m of GROQ_MODELS) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: m.id, messages, temperature: 0.2, max_completion_tokens: 700, ...m.extra })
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

async function callGemini(messages, key) {
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: messages[0].content }] },
        contents: [{ role: "user", parts: [{ text: messages[1].content }] }],
        generationConfig: { temperature: 0.2 }
      })
    }
  );
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
  const j = await r.json();
  return j.candidates?.[0]?.content?.parts?.map(p => p.text).join("");
}

async function ask(ex, level, previousHints) {
  let { provider, groqKey = "", geminiKey = "" } = await chrome.storage.sync.get([
    "provider", "groqKey", "geminiKey"
  ]);
  provider = provider || (groqKey ? "groq" : "pollinations");
  const messages = [
    { role: "system", content: SYSTEM },
    { role: "user", content: buildUser(ex, level, previousHints) }
  ];

  // Ordre d'essai : fournisseur choisi, puis les autres disponibles en secours.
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
      if (p === "groq" && groqKey) out = await callGroq(messages, groqKey);
      else if (p === "gemini" && geminiKey) out = await callGemini(messages, geminiKey);
      else if (p === "pollinations") out = await callPollinations(messages);
      else continue;
      if (out && out.trim()) return { ok: true, text: out.trim(), provider: p };
    } catch (e) {
      errors.push(e.message);
    }
  }
  return { ok: false, error: errors.join(" · ") || "Aucune réponse de l'IA." };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "vc-ask") {
    ask(msg.exercise, msg.level, msg.previousHints).then(sendResponse);
    return true; // réponse asynchrone
  }
  if (msg?.type === "vc-test-key") {
    const t0 = Date.now();
    callGroq([{ role: "user", content: "Le mot « abeille » est-il masculin ou féminin ? Réponds en un mot." }], msg.key)
      .then(text => sendResponse({ ok: true, text: text.trim(), ms: Date.now() - t0 }))
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
});
