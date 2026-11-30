# 🇬🇧 Anglais Facile

Une web app gratuite et open source pour **apprendre l'anglais en français**.
Rien à installer, pas de compte, pas de serveur : tout tourne dans le navigateur.

## Ce que tu peux faire

| Mode | Description |
| --- | --- |
| 🃏 **Cartes** | Cartes mémoire avec répétition espacée (système de Leitner) : les mots reviennent au bon moment |
| ✅ **Quiz** | QCM anglais → français et français → anglais |
| ⌨️ **Dictée** | Écoute le mot et tape-le, avec un retour lettre par lettre (inspiré de [qwerty-learner](https://github.com/RealKai42/qwerty-learner)) |
| 🎤 **Prononciation** | Dis le mot au micro, l'app vérifie (reconnaissance vocale du navigateur) |
| 🧩 **Phrases** | Remets les mots dans l'ordre pour former une phrase (inspiré d'[earthworm](https://github.com/cuixueshe/earthworm)) |
| 📈 **Progrès** | XP, série de jours, objectif quotidien, mots difficiles |

Contenu : **123 mots** répartis en 8 thèmes (bases, nourriture, voyage, travail, maison, émotions,
verbes irréguliers, **faux amis**), et **30 phrases** du niveau A1 au B1.

## Lancer l'app

Double-clique sur `index.html`, c'est tout.

Ou bien avec un petit serveur local :

```bash
python3 -m http.server 8000
```

puis ouvre http://localhost:8000.

## Mettre l'app en ligne (GitHub Pages)

1. Sur GitHub : **Settings → Pages**
2. Source : **Deploy from a branch**, branche `main`, dossier `/ (root)`
3. L'app sera disponible sur `https://<ton-pseudo>.github.io/anglais-facile/`

> GitHub Pages est gratuit pour les dépôts publics. Pour un dépôt privé, il faut un compte GitHub Pro.

## Ajouter du vocabulaire

Tout le contenu est dans [`js/data.js`](js/data.js). Pour ajouter un mot à un thème :

```js
{ en: "umbrella", fr: "parapluie", ex: "Take an umbrella.", exFr: "Prends un parapluie." },
```

Tu peux aussi créer un nouveau thème en copiant un bloc `{ id, name, emoji, level, words: [...] }`.

## Technique

- HTML, CSS et JavaScript, sans framework ni étape de build
- Voix : Web Speech API (`speechSynthesis` et `SpeechRecognition`)
- Progression enregistrée dans le `localStorage` du navigateur
- Mode sombre automatique, adapté au mobile

## Licence

MIT
