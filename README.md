<p align="center">
  <img src="docs/banner.svg" alt="Voltaire Coach" width="100%">
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-3.4.0-facc15">
  <img alt="Chrome" src="https://img.shields.io/badge/Chrome-extension-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Groq" src="https://img.shields.io/badge/IA-Groq%20(gratuit)-f55036">
  <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-22c55e">
</p>

**Voltaire Coach** est une extension Chrome pour **Projet Voltaire**. À chaque question, elle affiche dans un petit menu :

- ✅ **la réponse**, par exemple *👉 Clique sur « envoyé »* ;
- 💬 **le pourquoi**, en une phrase simple ;
- 📖 **un exemple** à déplier si tu veux mieux comprendre.

La réponse est préparée pendant que tu lis la question : elle est là tout de suite.

<p align="center">
  <img src="docs/panel.svg" alt="Aperçu du menu" width="760">
</p>

---

## 📥 Installation (2 minutes)

### Étape 1 : télécharger l'extension

**Option A, la plus simple : le ZIP**

1. En haut de cette page GitHub, clique sur le bouton vert **`<> Code`**.
2. Clique sur **Download ZIP** (*Télécharger le ZIP*).
3. Ouvre ton dossier **Téléchargements** et dézippe `voltaire-coach-main.zip` :
   - sur Windows : clic droit sur le ZIP → **Extraire tout…** → **Extraire** ;
   - sur Mac : double-clic sur le ZIP.
4. Tu obtiens un dossier **`voltaire-coach-main`**. Range-le dans un endroit où tu ne le supprimeras pas (par exemple *Documents*) : Chrome en a besoin en permanence.

**Option B : avec Git**

```bash
git clone https://github.com/Pacoclrt/voltaire-coach.git
```

### Étape 2 : l'ajouter à Chrome

1. Dans la barre d'adresse de Chrome, tape **`chrome://extensions`** puis **Entrée**.
2. En haut à droite, active **Mode développeur**.
3. Clique sur **Charger l'extension non empaquetée**.
4. Sélectionne le dossier **`voltaire-coach-main`** (ou `voltaire-coach` avec Git), celui qui contient `manifest.json`, puis clique sur **Sélectionner**.
5. *(Conseil)* Clique sur l'icône 🧩 de Chrome, puis sur l'épingle 📌 à côté de **Voltaire Coach**.

### Étape 3 : ajouter ta clé Groq (gratuite)

1. Va sur **[console.groq.com/keys](https://console.groq.com/keys)** et connecte-toi (avec Google, par exemple).
2. Clique sur **Create API Key**, donne-lui un nom, puis **copie** la clé (elle commence par `gsk_`).
3. Ouvre un exercice Projet Voltaire et clique sur la bulle **💡** à droite.
4. En bas du menu, colle la clé dans **🔑 Clé API Groq**, puis clique sur **OK**.

C'est prêt : la réponse s'affichera à chaque question. 🎉

> Sans clé, l'extension marche quand même avec une IA gratuite (Pollinations), mais elle met jusqu'à 45 secondes par réponse.

---

## 🕹️ Utilisation

| Action | Comment |
|---|---|
| Ouvrir / fermer le menu | Clic sur la bulle 💡, ou `Alt + H` |
| Voir un exemple | Clic sur **Voir un exemple** sous la réponse |
| Déplacer le menu | Glisser son en-tête (double-clic pour le remettre en place) |

La bulle tourne pendant l'analyse, puis affiche un **point vert** quand la réponse est prête.

**Exercices pris en charge**

- **Trouver la faute** : *👉 Clique sur « mot »* ou *👉 Clique sur « Il n'y a pas de faute »*.
- **Cliquer / Déposer** : un bloc de couleur par catégorie avec ses étiquettes. Ces exercices sont **vérifiés deux fois** par l'IA, car ils contiennent souvent des pièges.
- **Trouver les mots** (ex. trouver les noms) : la liste des mots à cliquer.

---

## ✨ Nouveautés v3

- **Tous les exercices reconnus**, y compris « Cliquer sur la préposition » (sans bouton « Valider »).
- **Des « pourquoi » exacts** : l'explication s'appuie sur les mots de la phrase, plus de règles générales inventées.
- **Plus rapide** : la réponse est souvent prête avant même d'ouvrir le menu (≈ 1 s sinon, ≈ 2,5 s pour un glisser-déposer vérifié deux fois).
- **Mots exacts** : « d'appel » et pas « appel », pour cliquer sans hésiter.
- **v3.1 — Règles sûres sans IA** : pluriels (-s, -x, -aux, invariables, exceptions lues dans le coup de pouce) et COD/COI (le, la, les → COD ; lui, leur, y → COI).
- **v3.1 — Phrases avec mot souligné** reconnues dans les glisser-déposer (ex. « Jean <u>les</u> apprécie. »).
- **v3.1 — Plus robuste** : délai maximal par requête et modèle Groq saturé évité automatiquement.
- **v3.1.2** : pluriels à double sens (« Lieu (poisson) » → lieus), groupes de mots affichés en un seul bloc (« vos collègues », un clic suffit), plus de fausse réponse sur l'écran de bilan.
- **v3.1.3** : règle sûre « auxiliaire être / avoir », groupes reliés par « et » (« les draps et les serviettes »), pas de nouvelle requête IA pendant la correction.
- **v3.2 — Mode ▶ Auto** : bouton dans l'en-tête du menu. Le coach clique la réponse (mot, « Il n'y a pas de faute », étiquettes à classer), valide puis passe à la question suivante. Il s'arrête à la fin de chaque série et ne s'active jamais pendant une évaluation, un test blanc ou une certification.
- **v3.3 — Temps d'attente réglable** : champ « ⏱ Attente avant de répondre » dans le menu (0 à 120 s, retenu d'une fois sur l'autre). En mode auto, un compte à rebours s'affiche avant chaque réponse.
- **v3.3.1 — Mode auto fiabilisé** : le panneau ne bloque plus les clics, les étiquettes sont retrouvées même si l'IA ajoute des guillemets, enchaînement aussi après une erreur, et meilleurs COD/COI pour me, te, nous, vous.
- **v3.3.2 → v3.3.5 — Glisser-déposer en auto** : zone de dépôt toujours trouvée, copies invisibles ignorées, fenêtres « Règle acquise » / « Question cruciale » fermées toutes seules, temps d'attente conservé.
- **v3.4 — Dictées** : pour « Écoutez la phrase et écrivez les mots manquants », le coach transcrit l'audio (Whisper via ta clé Groq), vérifie l'orthographe en contexte et remplit le champ en mode auto.

## 🔄 Mettre à jour

- **ZIP** : retélécharge le ZIP, remplace l'ancien dossier, puis clique sur **↻** sous Voltaire Coach dans `chrome://extensions`.
- **Git** : lance `git pull` dans le dossier, puis clique sur **↻**.

Actualise ensuite la page de l'exercice (**F5**).

## ❓ Problèmes fréquents

| Problème | Solution |
|---|---|
| « Manifest file is missing » | Tu as sélectionné le mauvais dossier : choisis celui qui contient `manifest.json`. |
| La bulle 💡 n'apparaît pas | Actualise la page de l'exercice (**F5**). |
| « Clé Groq invalide » | Recopie la clé en entier depuis console.groq.com (elle commence par `gsk_`). |
| Une réponse semble fausse | Menu de l'extension (icône dans la barre de Chrome) → *Options avancées* → **Vider le cache des réponses**. |

---

<details>
<summary><b>🛠️ Détails techniques</b></summary>

### Fichiers

```
voltaire-coach/
├── manifest.json   # Extension Chrome (Manifest V3)
├── content.js      # Lit la question et affiche le menu
├── background.js   # Interroge l'IA, double vérification, cache
├── popup.html/js   # Réglages (icône de l'extension)
└── docs/           # Images du README
```

### IA utilisée

Avec une clé Groq : `openai/gpt-oss-120b`, puis `gpt-oss-20b` et `qwen3.8-27b` en secours quand un quota gratuit est atteint (environ 1 000 requêtes par jour et par modèle). Sans clé : Pollinations.ai. Gemini est disponible dans les options avancées.

### Double vérification (Cliquer / Déposer)

1. Classement réfléchi.
2. Vérification indépendante, étiquette par étiquette.
3. Arbitrage avec vote à la majorité, seulement en cas de désaccord.

L'extension contrôle aussi qu'aucune étiquette n'est oubliée ni placée deux fois.

### Confidentialité

La clé est enregistrée seulement dans ton Chrome et n'est envoyée qu'à Groq. Seul le texte de l'exercice est envoyé à l'IA. Les 400 dernières réponses restent en cache dans le navigateur.

</details>

---

Projet personnel d'entraînement, **non affilié** au Projet Voltaire. L'IA peut se tromper : le *pourquoi* est là pour que tu puisses vérifier. · Licence [MIT](LICENSE)
