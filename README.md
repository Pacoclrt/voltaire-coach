<p align="center">
  <img src="docs/banner.svg" alt="Voltaire Coach" width="100%">
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Groq" src="https://img.shields.io/badge/IA-Groq%20gpt--oss--120b-f55036">
  <img alt="Vanilla JS" src="https://img.shields.io/badge/JS-vanilla-f7df1e?logo=javascript&logoColor=black">
  <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-22c55e">
</p>

**Voltaire Coach** est une extension Chrome qui affiche, à côté de chaque exercice **Projet Voltaire**, **la réponse en vert** (« 👉 Clique sur « envoyé » »), avec un **pourquoi** en une phrase simple et **un exemple** à déplier.

À chaque nouvelle question, elle lit la consigne et la phrase, interroge l'IA en arrière-plan et affiche la réponse dès qu'elle est prête.

<p align="center">
  <img src="docs/panel.svg" alt="Aperçu du menu" width="760">
</p>

---

## ✨ Fonctionnalités

| | |
|---|---|
| 🎯 **Simple** | La réponse en vert, le pourquoi, et le champ de clé. Rien d'autre. |
| ⚡ **Automatique** | À chaque question : 1) consigne, 2) texte, 3) requête IA. La réponse s'affiche toute seule. |
| 🧠 **Adapté à chaque exercice** | Le type est détecté automatiquement et la réponse est formulée en conséquence. |
| 📖 **Pourquoi + exemple** | Une phrase simple pour comprendre, et un menu déroulant *Voir un exemple* avec une autre phrase qui applique la même règle. |
| 🔄 **Remise à zéro automatique** | La réponse est masquée dès que la question suivante s'affiche. |
| 🟢 **Statut d'un coup d'œil** | La bulle tourne pendant l'analyse, puis affiche un point vert quand la réponse est prête. |
| 💾 **Cache des réponses** | Les questions déjà vues (Voltaire en repose souvent) reviennent instantanément, même après un rechargement, sans consommer de quota. |
| 🖱️ **Panneau déplaçable** | Glisse l'en-tête pour le placer où tu veux (double-clic pour le remettre en place). Position et ouverture sont mémorisées. |
| 🌗 **Thème clair / sombre** | Suit le thème de ton système. |
| 📱 **Responsive** | Sur mobile ou fenêtre étroite, le menu s'ouvre en bas de l'écran sur toute la largeur ; sur petit écran il utilise toute la hauteur disponible ; un panneau déplacé reste visible quand la fenêtre change de taille. |
| ⚡ **Instantané** | ~1 s avec une clé Groq gratuite, trois modèles en cascade pour ne jamais être bloqué. |
| 🛡️ **N'abîme pas le site** | Interface isolée dans un Shadow DOM, aucune modification de la page. |
| 🔑 **Clé dans le menu** | Champ de clé Groq toujours visible en bas du menu, avec le lien pour en obtenir une. |
| ⌨️ **Raccourcis** | `Alt + H` ouvre ou ferme le menu, `Échap` le ferme. |

### Types d'exercices pris en charge

| Type | Ce que fait la réponse |
|---|---|
| **Trouver la faute** | 👉 *Clique sur « mot »* ou 👉 *Clique sur « Il n'y a pas de faute »*. |
| **Cliquer / Déposer** | Un bloc de couleur par catégorie avec ses étiquettes, **vérifié deux fois** (voir plus bas). |
| **Trouver le nom / les mots** | La liste des mots à cliquer, dans l'ordre de la phrase. |
| **Compléter** | La bonne forme à écrire ou choisir. |
| **Autre** | Le type est déduit de la consigne. |

---

## 🚀 Installation

1. Clone le dépôt (ou télécharge le ZIP depuis GitHub et décompresse-le) :
   ```bash
   git clone https://github.com/Pacoclrt/voltaire-coach.git
   ```
2. Ouvre `chrome://extensions` et active le **Mode développeur** (en haut à droite).
3. Clique sur **Charger l'extension non empaquetée** et choisis le dossier `voltaire-coach`.
4. Ouvre un exercice Projet Voltaire (ou actualise la page avec `F5`) : la bulle 💡 apparaît en bas à droite.

## 🕹️ Utilisation

1. Ouvre la bulle 💡 une fois (ou `Alt + H`) : elle reste ouverte d'une question et d'une page à l'autre.
2. Colle ta clé Groq dans le champ **🔑 Clé API Groq** en bas du menu (lien *Obtenir une clé gratuite* juste au-dessus).
3. À chaque question, la réponse s'affiche en vert avec son *Pourquoi*. Clique sur **Voir un exemple** pour une autre phrase qui applique la règle.

## ⚡ Clé Groq (recommandé)

Avec une clé **Groq** gratuite, les réponses arrivent en ~1 seconde.

1. Crée une clé sur [console.groq.com/keys](https://console.groq.com/keys).
2. Colle-la dans le champ **🔑 Clé API Groq** en bas du menu de la bulle 💡, **ou** dans le popup de l'extension (clic sur son icône → *Tester la clé*).

La clé est stockée uniquement dans ton Chrome (`chrome.storage.sync`) et n'est envoyée qu'à Groq. **Elle n'est jamais écrite dans le code** : chacun utilise la sienne.

### Modèles utilisés (plan gratuit Groq)

| Ordre | Modèle | Rôle |
|---|---|---|
| 1 | `openai/gpt-oss-120b` | Principal : le plus fiable en grammaire |
| 2 | `openai/gpt-oss-20b` | Secours si le quota du 1er est atteint |
| 3 | `qwen/qwen3.8-27b` | Second secours |

Chaque modèle a **son propre quota** (≈ 30 requêtes/min, 1 000/jour, 200 000 tokens/jour) : quand l'un sature, l'extension bascule sur le suivant sans rien te demander. Une question coûte environ 1 000 à 1 500 tokens et **une seule requête est faite par question** (même si tu ne demandes pas la réponse), soit plusieurs centaines de questions par jour au total : largement assez pour une heure d'entraînement quotidienne.

### Sans clé / autres fournisseurs

| Fournisseur | Clé | Limite |
|---|---|---|
| **Pollinations.ai** | Aucune | ~1 réponse / 45 s par IP (attente automatique) |
| **Gemini** 2.5 Flash | Gratuite sur [aistudio.google.com](https://aistudio.google.com/apikey) | Large pour un usage perso |

Choix du fournisseur : menu de l'extension → *Options avancées*. Par défaut : Groq si une clé est enregistrée, sinon Pollinations. En cas d'échec, les autres fournisseurs servent de secours.

---

## 🏗️ Architecture

```
voltaire-coach/
├── manifest.json   # Manifest V3, s'active sur *.projet-voltaire.fr
├── content.js      # Extraction de l'exercice + menu (Shadow DOM)
├── background.js   # Prompts par type d'exercice + appels IA (avec secours)
├── popup.html/js   # Réglages : fournisseur et clés
└── docs/           # Images du README
```

```mermaid
flowchart LR
  A[Nouvelle question] -->|texte visible| B(content.js<br/>consigne + phrase + type)
  B -->|préchargement| C(background.js<br/>prompt adapté)
  C --> D{Fournisseur}
  D -->|clé, par défaut| F[Groq<br/>gpt-oss-120b → 20b → qwen]
  D -->|sans clé| E[Pollinations]
  D -->|clé| G[Gemini]
  E & F & G -->|réponse en cache| B
  B --> H[Réponse verte + pourquoi]
```

### Double vérification des « Cliquer / Déposer »

Ces exercices piègent souvent l'IA (genre de *espèce*, *orbite*, *éloge*…). Ils passent donc par plusieurs étapes :

1. **Classement** réfléchi (raisonnement `medium`), au format JSON.
2. **Vérification indépendante** (raisonnement `high`) : chaque étiquette est retestée une par une (« un/une X », remplacement…), et les oublis ou doublons détectés automatiquement sont signalés.
3. **Arbitrage** seulement en cas de désaccord entre 1 et 2 : une troisième passe tranche les étiquettes contestées, puis vote à la majorité.

L'extension contrôle aussi que chaque étiquette est placée exactement une fois, dans une catégorie qui existe sur la page. Compte une à deux secondes de plus avec Groq.

### Comment l'exercice est lu

Le site est une application React Native Web dont les classes CSS changent à chaque version. Plutôt que de dépendre de sélecteurs fragiles, `content.js` lit le **texte visible** de la page et le découpe à l'aide de repères stables :

- 1ʳᵉ ligne → type d'exercice, 2ᵉ ligne → consigne ;
- tout ce qui suit jusqu'à `VALIDER` / `IL N'Y A PAS DE FAUTE` / `COUP DE POUCE` → contenu ;
- le bloc *Coup de pouce* du site est transmis à l'IA comme contexte ;
- les phrases découpées mot par mot (exercices à cliquer) sont recollées en une phrase ;
- dans un *Cliquer / Déposer*, le site affiche chaque étiquette en double : les lignes doublées sont les étiquettes, les autres les catégories.

### Performances

- Lecture de la page seulement quand elle est stable (350 ms sans changement) et pendant un moment creux du navigateur (`requestIdleCallback`) ; rien n'est fait quand l'onglet est en arrière-plan.
- Interface construite une seule fois : seuls les éléments qui changent sont mis à jour, sans re-rendu complet.
- Une seule requête par question, même en cas de double déclenchement, et cache persistant (400 dernières réponses).
- Animations limitées à `transform` / `opacity`, désactivées si `prefers-reduced-motion`.

### Déboguer

Dans la console de la page de l'exercice :

```js
__voltaireCoachExtract()
```

renvoie exactement ce qui est envoyé à l'IA.

---

## ⚠️ Avertissement

Projet personnel d'entraînement, **non affilié** au Projet Voltaire ni au Groupe Voltaire. L'IA peut se tromper : la règle expliquée est là pour que tu puisses vérifier son raisonnement.

## 📄 Licence

[MIT](LICENSE)
