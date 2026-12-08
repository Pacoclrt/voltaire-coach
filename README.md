<p align="center">
  <img src="docs/banner.svg" alt="Voltaire Coach" width="100%">
</p>

<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white">
  <img alt="IA gratuite" src="https://img.shields.io/badge/IA-gratuite%20sans%20clé-facc15">
  <img alt="Vanilla JS" src="https://img.shields.io/badge/JS-vanilla-f7df1e?logo=javascript&logoColor=black">
  <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-22c55e">
</p>

**Voltaire Coach** est une extension Chrome qui ajoute un petit menu d'aide aux exercices **Projet Voltaire**.
Elle lit la consigne et le texte de l'exercice affiché, puis une IA gratuite te donne :

- 💡 **un indice** qui te remet sur la voie sans rien dévoiler (un deuxième indice plus précis si tu cliques à nouveau) ;
- ✅ **la réponse**, toujours accompagnée de **la règle de grammaire** et d'une astuce pour la retenir.

L'objectif : comprendre pourquoi, plutôt que deviner.

<p align="center">
  <img src="docs/panel.svg" alt="Aperçu du menu" width="380">
</p>

---

## ✨ Fonctionnalités

| | |
|---|---|
| 🎯 **Deux boutons, c'est tout** | *Indice* quand tu bloques, *Réponse* quand tu sèches. |
| 🧠 **Adapté à chaque exercice** | Le type est détecté automatiquement et la réponse est formulée en conséquence. |
| 📖 **Toujours la règle** | Chaque réponse explique la règle de grammaire et donne un moyen mnémotechnique. |
| 🔄 **Remise à zéro automatique** | Les indices s'effacent quand tu passes à la question suivante. |
| 🆓 **Gratuit, sans compte** | Pollinations.ai par défaut, Groq ou Gemini (clés gratuites) en option et en secours. |
| 🛡️ **N'abîme pas le site** | Interface isolée dans un Shadow DOM, aucune modification de la page. |
| ⌨️ **Raccourci** | `Alt + H` ouvre et ferme le menu. |

### Types d'exercices pris en charge

| Type | Ce que fait la réponse |
|---|---|
| **Trouver la faute** | 👉 *Clique sur « mot »* (avec la correction), ou 👉 *Clique sur « Il n'y a pas de faute »*. |
| **Cliquer / Déposer** | Le classement complet, catégorie par catégorie. |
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

1. Clique sur la bulle 💡 (ou `Alt + H`).
2. Vérifie dans l'encadré gris que la consigne a bien été lue (*Texte extrait* montre tout ce qui a été récupéré).
3. **💡 Indice** → un rappel de règle. Re-clique pour un indice plus ciblé.
4. **✅ Réponse** → la solution, la règle et une astuce.

## ⚙️ Fournisseurs d'IA

Clique sur l'icône de l'extension pour choisir le fournisseur.

| Fournisseur | Clé | Limite | Vitesse |
|---|---|---|---|
| **Pollinations.ai** *(par défaut)* | Aucune | ~1 réponse / 45 s par IP (l'extension attend et réessaie toute seule) | Lente si tu enchaînes |
| **Groq** — Llama 3.3 70B | Gratuite sur [console.groq.com](https://console.groq.com/keys) | Large pour un usage perso | ⚡ Quasi instantané |
| **Gemini** — 2.5 Flash | Gratuite sur [aistudio.google.com](https://aistudio.google.com/apikey) | Large pour un usage perso | Rapide |

Si le fournisseur choisi échoue, les autres sont essayés automatiquement. Les clés restent dans le stockage de Chrome (`chrome.storage.sync`) et ne sont envoyées qu'au fournisseur concerné.

> 💡 Conseil : une clé Groq gratuite rend l'extension bien plus agréable.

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
  A[Page de l'exercice] -->|texte visible| B(content.js<br/>extraction + type)
  B -->|Indice / Réponse| C(background.js<br/>prompt adapté)
  C --> D{Fournisseur}
  D -->|par défaut| E[Pollinations]
  D -->|clé| F[Groq]
  D -->|clé| G[Gemini]
  E & F & G -->|Markdown| B
```

### Comment l'exercice est lu

Le site est une application React Native Web dont les classes CSS changent à chaque version. Plutôt que de dépendre de sélecteurs fragiles, `content.js` lit le **texte visible** de la page et le découpe à l'aide de repères stables :

- 1ʳᵉ ligne → type d'exercice, 2ᵉ ligne → consigne ;
- tout ce qui suit jusqu'à `VALIDER` / `IL N'Y A PAS DE FAUTE` / `COUP DE POUCE` → contenu ;
- le bloc *Coup de pouce* du site est transmis à l'IA comme contexte ;
- les phrases découpées mot par mot (exercices à cliquer) sont recollées en une phrase.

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
