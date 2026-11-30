// THEMES et SENTENCES viennent de data.js (chargé avant ce fichier)

/* ================= Utilitaires ================= */
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const norm = (s) =>
  String(s).toLowerCase().replace(/[’‘`]/g, "'").replace(/[.,!?;:"]/g, "").replace(/\s+/g, " ").trim();
const DAY = 86400000;
const localDay = (d = new Date()) => d.toLocaleDateString("sv"); // AAAA-MM-JJ

/* ================= Sauvegarde ================= */
const KEY = "anglais-facile-v1";
const DEFAULT = {
  xp: 0,
  streak: 0,
  lastDay: null,
  todayXp: 0,
  todayDate: null,
  words: {},
  sentencesDone: {},
  settings: { accent: "en-US", rate: 0.9, goal: 50, voiceEngine: "browser", elevenVoice: "aE4DwcckP6CgAm5UAzso" },
};
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { ...structuredClone(DEFAULT), ...raw, settings: { ...DEFAULT.settings, ...(raw.settings || {}) } };
  } catch {
    return structuredClone(DEFAULT);
  }
}
let state = load();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* stockage indisponible : on continue sans sauvegarder */
  }
}
function rollDay() {
  const t = localDay();
  if (state.todayDate !== t) {
    state.todayDate = t;
    state.todayXp = 0;
  }
  const yesterday = localDay(new Date(Date.now() - DAY));
  if (state.lastDay !== t && state.lastDay !== yesterday) {
    // série cassée (affichage seulement, mise à jour à la prochaine activité)
    if (state.lastDay) state.streak = 0;
  }
}
function addXp(n) {
  rollDay();
  const t = localDay();
  if (state.lastDay !== t) {
    const yesterday = localDay(new Date(Date.now() - DAY));
    state.streak = state.lastDay === yesterday ? state.streak + 1 : 1;
    state.lastDay = t;
  }
  const before = state.todayXp;
  state.xp += n;
  state.todayXp += n;
  save();
  renderChips();
  if (before < state.settings.goal && state.todayXp >= state.settings.goal) {
    toast("🎉 Objectif du jour atteint !");
  } else {
    toast(`+${n} XP`);
  }
}

/* ================= Mots & répétition espacée ================= */
// Système de boîtes (Leitner) : chaque bonne réponse fait monter le mot d'une boîte.
const INTERVALS = [0, 1, 2, 4, 8, 16, 32]; // jours avant la prochaine révision
const LEARNED_BOX = 3;
const ALL_WORDS = THEMES.flatMap((t) => t.words.map((w) => ({ ...w, id: `${t.id}:${w.en}`, theme: t })));
const wordsOf = (themeId) => ALL_WORDS.filter((w) => w.theme.id === themeId);
const ws = (id) => state.words[id];

function grade(id, quality) {
  // quality : 0 = raté, 1 = difficile, 2 = facile
  const s = state.words[id] || { box: 0, due: 0, ok: 0, ko: 0 };
  if (quality === 0) {
    s.box = 0;
    s.ko++;
  } else if (quality === 1) {
    s.box = Math.max(1, s.box);
    s.ok++;
  } else {
    s.box = Math.min(INTERVALS.length - 1, s.box + 1);
    s.ok++;
  }
  s.due = Date.now() + INTERVALS[s.box] * DAY;
  state.words[id] = s;
  save();
}
const isDue = (w) => ws(w.id) && ws(w.id).due <= Date.now();
const isLearned = (w) => ws(w.id) && ws(w.id).box >= LEARNED_BOX;
const mastery = (list) =>
  list.length ? list.reduce((a, w) => a + Math.min(ws(w.id)?.box || 0, LEARNED_BOX), 0) / (LEARNED_BOX * list.length) : 0;

function pickSession(list, size = 10) {
  const due = shuffle(list.filter(isDue));
  const fresh = list.filter((w) => !ws(w.id));
  let picked = [...due, ...fresh].slice(0, size);
  if (picked.length < Math.min(size, list.length)) {
    const rest = shuffle(list.filter((w) => !picked.includes(w)));
    picked = [...picked, ...rest].slice(0, Math.min(size, list.length));
  }
  return shuffle(picked);
}
function listFor(themeId) {
  if (themeId === "review") {
    const due = ALL_WORDS.filter(isDue);
    return due.length ? due : ALL_WORDS.filter((w) => ws(w.id));
  }
  return wordsOf(themeId);
}
const themeById = (id) => THEMES.find((t) => t.id === id);

/* ================= Voix ================= */
const canSpeak = "speechSynthesis" in window;
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  const acc = state.settings.accent;
  return (
    voices.find((v) => v.lang === acc && /natural|premium|enhanced|google/i.test(v.name)) ||
    voices.find((v) => v.lang === acc) ||
    voices.find((v) => v.lang.replace("_", "-").startsWith(acc)) ||
    voices.find((v) => v.lang.startsWith("en"))
  );
}
function browserSpeak(text, rate) {
  if (!canSpeak) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = state.settings.accent;
  u.rate = rate ?? state.settings.rate;
  const v = pickVoice();
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
if (canSpeak) speechSynthesis.getVoices();

/* ---- Voix ElevenLabs (optionnelle) ----
   La clé API est saisie par l'utilisateur dans les Réglages et reste dans le
   localStorage de son navigateur : elle n'est jamais écrite dans le code. */
const DEFAULT_ELEVEN_VOICE = "aE4DwcckP6CgAm5UAzso";
const ELEVEN_KEY_STORE = "anglais-facile-elevenlabs-key";
const getElevenKey = () => {
  try {
    return localStorage.getItem(ELEVEN_KEY_STORE) || "";
  } catch {
    return "";
  }
};
const setElevenKey = (k) => {
  try {
    k ? localStorage.setItem(ELEVEN_KEY_STORE, k) : localStorage.removeItem(ELEVEN_KEY_STORE);
  } catch {
    /* stockage indisponible */
  }
};
const useEleven = () => state.settings.voiceEngine === "elevenlabs" && !!getElevenKey();
const audioCache = new Map(); // évite de repayer un mot déjà généré pendant la session
let currentAudio = null;
let speakToken = 0;
let lastVoiceError = 0;

async function elevenAudioUrl(text) {
  const voice = (state.settings.elevenVoice || DEFAULT_ELEVEN_VOICE).trim();
  const cacheKey = `${voice}|${text}`;
  if (audioCache.has(cacheKey)) return audioCache.get(cacheKey);
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": getElevenKey(), "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_flash_v2_5" }),
    }
  );
  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j?.detail?.message || j?.detail?.status || "";
    } catch {
      /* réponse non JSON */
    }
    const err = new Error(detail || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const url = URL.createObjectURL(await res.blob());
  audioCache.set(cacheKey, url);
  return url;
}
function stopSpeech() {
  speakToken++;
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (canSpeak) speechSynthesis.cancel();
}
function speak(text, rate) {
  stopSpeech();
  if (!useEleven()) return browserSpeak(text, rate);
  const token = speakToken;
  elevenAudioUrl(text)
    .then((url) => {
      if (token !== speakToken) return;
      const a = new Audio(url);
      a.preservesPitch = true;
      a.playbackRate = Math.max(0.5, rate ?? state.settings.rate);
      currentAudio = a;
      a.play().catch(() => {});
    })
    .catch((err) => {
      if (token !== speakToken) return;
      if (Date.now() - lastVoiceError > 5000) {
        lastVoiceError = Date.now();
        const why =
          err.status === 401 ? "clé refusée" : err.status === 404 ? "voix introuvable" : err.status === 429 ? "trop de requêtes" : "erreur";
        toast(`ElevenLabs : ${why} — voix du navigateur utilisée`);
      }
      browserSpeak(text, rate);
    });
}

/* ================= UI commune ================= */
let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1400);
}
function renderChips() {
  rollDay();
  $("#chips").innerHTML = `
    <span class="chip" title="Série de jours">🔥 ${state.streak}</span>
    <span class="chip xp" title="XP aujourd'hui">⚡ ${state.todayXp}/${state.settings.goal}</span>`;
}
let keyHandler = null;
function onKey(fn) {
  keyHandler = fn;
}
document.addEventListener("keydown", (e) => {
  if (keyHandler && !e.metaKey && !e.ctrlKey && !e.altKey) keyHandler(e);
});
const speakerBtn = (text, label = "Écouter") =>
  `<button class="icon-btn" data-say="${esc(text)}" aria-label="${label}" title="${label}">🔊</button>`;
app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-say]");
  if (b) {
    e.stopPropagation();
    speak(b.dataset.say);
  }
});
function exTop(back, i, n) {
  return `<div class="ex-top">
    <a href="${back}" class="close" aria-label="Quitter">✕</a>
    <div class="bar"><i style="width:${(i / n) * 100}%"></i></div>
    <span class="count">${Math.min(i + 1, n)}/${n}</span>
  </div>`;
}
function endScreen({ back, retry, good, total, xp, title }) {
  const pct = total ? Math.round((good / total) * 100) : 0;
  const trophy = pct >= 90 ? "🏆" : pct >= 60 ? "🌟" : "💪";
  const msg = pct >= 90 ? "Excellent travail !" : pct >= 60 ? "Bien joué !" : "Continue, tu progresses !";
  app.innerHTML = `<div class="ex fade-in"><div class="card end">
    <div class="trophy">${trophy}</div>
    <h2>${title || msg}</h2>
    <p class="muted">Session terminée</p>
    <div class="score">
      <div><b>${good}/${total}</b><span class="muted">réussis</span></div>
      <div><b>${pct}%</b><span class="muted">précision</span></div>
      <div><b>+${xp}</b><span class="muted">XP</span></div>
    </div>
    <div class="actions">
      <button class="btn primary" id="retry">Recommencer</button>
      <a class="btn ghost" href="${back}">Retour</a>
    </div>
  </div></div>`;
  $("#retry").onclick = retry;
  onKey((e) => {
    if (e.key === "Enter") retry();
  });
}
function emptyState(back) {
  app.innerHTML = `<div class="ex"><div class="card empty">
    <p style="font-size:48px;margin:0">🌱</p>
    <h2>Rien à réviser pour l'instant</h2>
    <p>Commence par apprendre quelques mots dans un thème. Les mots reviendront ici au bon moment.</p>
    <a class="btn primary" href="${back}">Choisir un thème</a></div></div>`;
}

/* ================= Vues ================= */
function viewHome() {
  rollDay();
  const learned = ALL_WORDS.filter(isLearned).length;
  const due = ALL_WORDS.filter(isDue).length;
  const pct = Math.min(100, Math.round((state.todayXp / state.settings.goal) * 100));
  const hour = new Date().getHours();
  const hello = hour < 18 ? "Hello!" : "Good evening!";
  app.innerHTML = `<div class="fade-in">
    <section class="hero">
      <div class="card hero-main">
        <span class="deco" aria-hidden="true">Hi!</span>
        <h1>${hello} 👋</h1>
        <p>${
          due
            ? `Tu as <b>${due} mot${due > 1 ? "s" : ""}</b> à réviser aujourd'hui. Quelques minutes suffisent.`
            : learned
              ? "Tout est à jour ! Découvre un nouveau thème ou entraîne-toi sur les phrases."
              : "Bienvenue ! Choisis un thème ci-dessous pour apprendre tes premiers mots."
        }</p>
        ${
          due
            ? `<a class="btn primary" href="#/cards/review">Réviser ${due} mot${due > 1 ? "s" : ""} →</a>`
            : `<a class="btn primary" href="#/theme/${THEMES[0].id}">Commencer →</a>`
        }
      </div>
      <div class="card goal">
        <div class="goal-top">
          <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
          <div>
            <h3>Objectif du jour</h3>
            <p class="muted" style="margin:4px 0 0">${state.todayXp} / ${state.settings.goal} XP</p>
          </div>
        </div>
        <div class="stats-mini">
          <div><b>🔥 ${state.streak}</b><small>jours</small></div>
          <div><b>${learned}</b><small>mots appris</small></div>
          <div><b>${state.xp}</b><small>XP total</small></div>
        </div>
      </div>
    </section>

    <div class="section-title"><h2>Thèmes de vocabulaire</h2><span class="muted">${ALL_WORDS.length} mots</span></div>
    <div class="themes">
      ${THEMES.map((t) => {
        const list = wordsOf(t.id);
        const m = Math.round(mastery(list) * 100);
        return `<a class="card theme-card" href="#/theme/${t.id}">
          <span class="emoji">${t.emoji}</span>
          <h3>${esc(t.name)}</h3>
          <div class="bar"><i style="width:${m}%"></i></div>
          <div class="meta"><span>${list.length} mots · ${m}%</span><span class="badge">${t.level}</span></div>
        </a>`;
      }).join("")}
    </div>

    <a class="card promo" href="#/sentences">
      <span class="emoji">🧩</span>
      <div><h3>Construis des phrases</h3><p class="muted" style="margin:2px 0 0">Remets les mots dans l'ordre pour former des phrases utiles du quotidien.</p></div>
    </a>
  </div>`;
}

function viewTheme(id) {
  const t = themeById(id);
  if (!t) return (location.hash = "#/");
  const list = wordsOf(id);
  const m = Math.round(mastery(list) * 100);
  const modes = [
    { k: "cards", ic: "🃏", c: "var(--accent-soft)", h: "Cartes", p: "Mémorise avec la répétition espacée" },
    { k: "quiz", ic: "✅", c: "var(--good-soft)", h: "Quiz", p: "Choisis la bonne traduction" },
    { k: "dictation", ic: "⌨️", c: "var(--blue-soft)", h: "Dictée", p: "Écoute et écris le mot" },
    { k: "speak", ic: "🎤", c: "var(--warn-soft)", h: "Prononciation", p: "Dis le mot à voix haute" },
  ];
  app.innerHTML = `<div class="fade-in">
    <a class="back" href="#/">← Tous les thèmes</a>
    <div class="theme-head">
      <span class="emoji">${t.emoji}</span>
      <div>
        <h1>${esc(t.name)}</h1>
        <span class="muted">${list.length} mots · niveau ${t.level} · ${list.filter(isLearned).length} appris</span>
        <div class="bar"><i style="width:${m}%"></i></div>
      </div>
    </div>
    <div class="modes">
      ${modes
        .map(
          (md) => `<a class="card mode" href="#/${md.k}/${id}">
        <span class="ic" style="background:${md.c}">${md.ic}</span><h3>${md.h}</h3><p>${md.p}</p></a>`
        )
        .join("")}
    </div>
    <div class="section-title"><h2>Liste des mots</h2></div>
    <ul class="card word-list">
      ${list
        .map((w) => {
          const box = ws(w.id)?.box || 0;
          return `<li>${speakerBtn(w.en)}
          <div class="w"><b>${esc(w.en)}</b><span>${esc(w.fr)}${w.note ? ` · <em>${esc(w.note)}</em>` : ""}</span></div>
          <div class="dots" title="Maîtrise">${[1, 2, 3].map((i) => `<i class="${box >= i ? "on" : ""}"></i>`).join("")}</div>
        </li>`;
        })
        .join("")}
    </ul>
  </div>`;
}

/* ---------- Cartes mémoire ---------- */
function viewCards(id) {
  const back = id === "review" ? "#/" : `#/theme/${id}`;
  const list = listFor(id);
  if (!list.length) return emptyState("#/");
  const session = id === "review" ? shuffle(list).slice(0, 20) : pickSession(list);
  let i = 0, good = 0, xp = 0, flipped = false;

  function show() {
    if (i >= session.length) {
      return endScreen({ back, retry: () => viewCards(id), good, total: session.length, xp });
    }
    const w = session[i];
    flipped = false;
    app.innerHTML = `<div class="ex fade-in">
      ${exTop(back, i, session.length)}
      <div class="flash" id="flash" role="button" tabindex="0" aria-label="Retourner la carte">
        <div class="flash-inner">
          <div class="card face front">
            <span class="prompt-label">${ws(w.id) ? "Révision" : "Nouveau mot"}</span>
            <div class="big-word">${esc(w.en)}</div>
            ${speakerBtn(w.en)}
            <span class="tap-hint">Clique ou appuie sur <span class="kbd">Espace</span> pour voir la traduction</span>
          </div>
          <div class="card face back">
            <div class="big-word" style="font-size:28px">${esc(w.en)}</div>
            <div class="translation">${esc(w.fr)}</div>
            ${w.note ? `<div class="note">${esc(w.note)}</div>` : ""}
            <div class="example">${speakerBtn(w.ex, "Écouter l'exemple")}<div><p>${esc(w.ex)}</p><p class="fr">${esc(w.exFr)}</p></div></div>
          </div>
        </div>
      </div>
      <div class="grade" id="grade" hidden>
        <button class="btn bad" data-q="0">😕 À revoir<small><span class="kbd">1</span></small></button>
        <button class="btn warn" data-q="1">🤔 Difficile<small><span class="kbd">2</span></small></button>
        <button class="btn good" data-q="2">😎 Facile<small><span class="kbd">3</span></small></button>
      </div>
    </div>`;
    speak(w.en);
    const flash = $("#flash");
    const flip = () => {
      flipped = !flipped;
      flash.classList.toggle("flipped", flipped);
      $("#grade").hidden = false;
    };
    flash.onclick = flip;
    $("#grade").onclick = (e) => {
      const b = e.target.closest("[data-q]");
      if (b) answer(+b.dataset.q);
    };
    onKey((e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        flip();
      } else if (flipped && ["1", "2", "3"].includes(e.key)) answer(+e.key - 1);
    });
  }
  function answer(q) {
    const w = session[i];
    grade(w.id, q);
    const gain = [2, 5, 10][q];
    xp += gain;
    if (q > 0) good++;
    addXp(gain);
    if (q === 0 && !session.slice(i + 1).includes(w)) session.push(w); // revoir en fin de session
    i++;
    show();
  }
  show();
}

/* ---------- Quiz ---------- */
function viewQuiz(id) {
  const back = id === "review" ? "#/" : `#/theme/${id}`;
  const list = listFor(id);
  if (!list.length) return emptyState("#/");
  const session = pickSession(list, 10);
  let i = 0, good = 0, xp = 0, locked = false;

  function show() {
    if (i >= session.length) return endScreen({ back, retry: () => viewQuiz(id), good, total: session.length, xp });
    const w = session[i];
    const toFr = Math.random() < 0.5;
    const pool = list.length >= 4 ? list : ALL_WORDS;
    const distractors = shuffle(pool.filter((x) => x.id !== w.id && x.fr !== w.fr)).slice(0, 3);
    const options = shuffle([w, ...distractors]);
    locked = false;
    app.innerHTML = `<div class="ex fade-in">
      ${exTop(back, i, session.length)}
      <div class="card question">
        <span class="prompt-label">${toFr ? "Que veut dire…" : "Comment dit-on en anglais…"}</span>
        <div class="big-word">${esc(toFr ? w.en : w.fr)}</div>
        ${toFr ? speakerBtn(w.en) : ""}
      </div>
      <div class="options">
        ${options
          .map(
            (o, k) =>
              `<button class="option" data-id="${esc(o.id)}"><span class="kbd">${k + 1}</span>${esc(toFr ? o.fr : o.en)}</button>`
          )
          .join("")}
      </div>
      <div id="fb"></div>
    </div>`;
    if (toFr) speak(w.en);
    const buttons = [...app.querySelectorAll(".option")];
    buttons.forEach((b) => (b.onclick = () => choose(b)));
    onKey((e) => {
      const n = +e.key;
      if (!locked && n >= 1 && n <= buttons.length) choose(buttons[n - 1]);
      else if (locked && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        next();
      }
    });

    function choose(b) {
      if (locked) return;
      locked = true;
      const ok = b.dataset.id === w.id;
      buttons.forEach((x) => {
        x.disabled = true;
        if (x.dataset.id === w.id) x.classList.add("correct");
      });
      if (!ok) b.classList.add("wrong");
      grade(w.id, ok ? 2 : 0);
      if (ok) {
        good++;
        xp += 10;
        addXp(10);
      }
      speak(w.en);
      $("#fb").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}">
        <span>${ok ? "✅ Bravo !" : `❌ Réponse : <b>${esc(w.en)}</b> = ${esc(w.fr)}`}</span>
        <button class="btn ${ok ? "good" : "bad"} sm" id="next">Continuer <span class="kbd">↵</span></button></div>`;
      $("#next").onclick = next;
      $("#next").focus();
    }
  }
  function next() {
    i++;
    show();
  }
  show();
}

/* ---------- Dictée (inspirée de qwerty-learner) ---------- */
function viewDictation(id) {
  const back = id === "review" ? "#/" : `#/theme/${id}`;
  const list = listFor(id);
  if (!list.length) return emptyState("#/");
  const session = pickSession(list, 10);
  let i = 0, good = 0, xp = 0;

  function show() {
    if (i >= session.length) return endScreen({ back, retry: () => viewDictation(id), good, total: session.length, xp });
    const w = session[i];
    const target = w.en;
    let mistakes = 0, hints = 0, revealed = false;
    app.innerHTML = `<div class="ex fade-in">
      ${exTop(back, i, session.length)}
      <div class="card dict">
        <span class="prompt-label">Écoute et écris le mot</span>
        <div class="listen-row">
          <button class="listen-big" id="play" aria-label="Réécouter">🔊</button>
        </div>
        <p class="muted" style="margin:0 0 4px">Indice : <b>${esc(w.fr)}</b></p>
        <div class="slots" id="slots" aria-hidden="true"></div>
        <input class="type-input" id="inp" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Ta réponse" placeholder="Tape ici…" />
        <div id="fb"></div>
        <div class="tools">
          <button class="btn sm ghost" id="slow">🐢 Lentement</button>
          <button class="btn sm ghost" id="hint">💡 Une lettre</button>
          <button class="btn sm ghost" id="skip">Passer →</button>
        </div>
      </div>
    </div>`;
    const inp = $("#inp");
    const slots = $("#slots");
    const paint = () => {
      const v = inp.value;
      slots.innerHTML = [...target]
        .map((ch, k) => {
          if (ch === " ") return `<span class="sp"> </span>`;
          const typed = v[k];
          if (typed == null) return `<span class="${k === v.length ? "cur" : ""}">${revealed ? esc(ch) : "&nbsp;"}</span>`;
          const ok = typed.toLowerCase() === ch.toLowerCase();
          return `<span class="${ok ? "ok" : "ko"}">${esc(typed)}</span>`;
        })
        .join("");
    };
    paint();
    speak(target);
    setTimeout(() => inp.focus(), 50);
    inp.oninput = paint;
    $("#play").onclick = () => {
      speak(target);
      inp.focus();
    };
    $("#slow").onclick = () => {
      speak(target, 0.5);
      inp.focus();
    };
    $("#hint").onclick = () => {
      hints++;
      let k = 0;
      while (k < target.length && inp.value[k] && inp.value[k].toLowerCase() === target[k].toLowerCase()) k++;
      inp.value = target.slice(0, k + 1);
      paint();
      inp.focus();
    };
    $("#skip").onclick = () => {
      grade(w.id, 0);
      i++;
      show();
    };
    onKey((e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        check();
      } else if (e.key === "Tab") {
        e.preventDefault();
        speak(target);
      }
    });
    function check() {
      if (norm(inp.value) === norm(target)) {
        const clean = mistakes === 0 && hints === 0;
        grade(w.id, clean ? 2 : 1);
        const gain = clean ? 10 : 4;
        if (clean) good++;
        xp += gain;
        addXp(gain);
        $("#fb").innerHTML = `<div class="feedback good"><span>✅ ${esc(target)} — ${esc(w.fr)}</span></div>`;
        inp.disabled = true;
        setTimeout(() => {
          i++;
          show();
        }, 900);
      } else {
        mistakes++;
        const card = $(".dict");
        card.classList.remove("shake");
        void card.offsetWidth;
        card.classList.add("shake");
        if (mistakes >= 2) {
          revealed = true;
          $("#fb").innerHTML = `<div class="feedback bad"><span>La bonne orthographe : <b>${esc(target)}</b>. Recopie-la pour continuer.</span></div>`;
        } else {
          $("#fb").innerHTML = `<div class="feedback bad"><span>Pas tout à fait… réessaie ! (<span class="kbd">Tab</span> pour réécouter)</span></div>`;
        }
        speak(target);
        paint();
      }
    }
  }
  show();
}

/* ---------- Prononciation ---------- */
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
function viewSpeak(id) {
  const back = id === "review" ? "#/" : `#/theme/${id}`;
  const list = listFor(id);
  if (!list.length) return emptyState("#/");
  const session = pickSession(list, 8);
  let i = 0, good = 0, xp = 0, rec = null;

  function show() {
    if (rec) rec.abort();
    if (i >= session.length) return endScreen({ back, retry: () => viewSpeak(id), good, total: session.length, xp });
    const w = session[i];
    let done = false;
    app.innerHTML = `<div class="ex fade-in">
      ${exTop(back, i, session.length)}
      <div class="card dict">
        <span class="prompt-label">Écoute, puis dis le mot</span>
        <div class="big-word" style="margin:10px 0 2px">${esc(w.en)}</div>
        <p class="muted" style="margin:0 0 10px">${esc(w.fr)}</p>
        <div class="listen-row">
          ${speakerBtn(w.en)}
          <button class="icon-btn" id="slow" title="Lentement" aria-label="Écouter lentement">🐢</button>
        </div>
        ${
          Recognition
            ? `<button class="mic" id="mic" aria-label="Parler">🎤</button>
               <p class="heard" id="heard">Appuie sur le micro et prononce le mot</p>`
            : `<p class="note" style="display:inline-block">La reconnaissance vocale n'est pas disponible dans ce navigateur (essaie Chrome, Edge ou Safari). Tu peux quand même t'entraîner en répétant et en t'évaluant.</p>`
        }
        <div id="fb"></div>
        <div class="tools" id="self">
          <button class="btn sm bad" data-self="0">À retravailler</button>
          <button class="btn sm good" data-self="1">Je l'ai bien dit</button>
        </div>
      </div>
    </div>`;
    speak(w.en);
    $("#slow").onclick = () => speak(w.en, 0.5);
    $("#self").onclick = (e) => {
      const b = e.target.closest("[data-self]");
      if (b) finish(b.dataset.self === "1", true);
    };
    if (Recognition) $("#mic").onclick = listen;
    onKey((e) => {
      if (e.key === "Enter" && done) {
        i++;
        show();
      }
    });

    function listen() {
      if (rec) rec.abort();
      rec = new Recognition();
      rec.lang = state.settings.accent;
      rec.maxAlternatives = 5;
      rec.interimResults = false;
      const mic = $("#mic");
      mic.classList.add("listening");
      $("#heard").textContent = "J'écoute…";
      rec.onresult = (ev) => {
        const alts = [...ev.results[0]].map((a) => a.transcript);
        const ok = alts.some((a) => norm(a) === norm(w.en) || norm(a).split(" ").includes(norm(w.en)) || norm(a).includes(norm(w.en)));
        $("#heard").innerHTML = `J'ai entendu : « <b>${esc(alts[0])}</b> »`;
        finish(ok, false);
      };
      rec.onerror = (ev) => {
        $("#heard").textContent =
          ev.error === "not-allowed" ? "Autorise l'accès au micro pour utiliser cet exercice." : "Je n'ai rien entendu, réessaie.";
      };
      rec.onend = () => mic.classList.remove("listening");
      rec.start();
    }
    function finish(ok, self) {
      if (done) return;
      done = true;
      grade(w.id, ok ? 2 : 0);
      if (ok) {
        good++;
        xp += 10;
        addXp(10);
      }
      $("#self").hidden = true;
      $("#fb").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}">
        <span>${ok ? (self ? "👍 Bien !" : "✅ Parfait, c'est bien prononcé !") : "🔁 Écoute encore et répète plusieurs fois."}</span>
        <span style="display:flex;gap:8px">${!ok && Recognition && !self ? `<button class="btn sm ghost" id="again">Réessayer</button>` : ""}
        <button class="btn sm ${ok ? "good" : "bad"}" id="next">Suivant <span class="kbd">↵</span></button></span></div>`;
      $("#next").onclick = () => {
        i++;
        show();
      };
      const again = $("#again");
      if (again)
        again.onclick = () => {
          done = false;
          if (ok === false) state.words[w.id].ko--; // ne pas compter deux fois
          $("#fb").innerHTML = "";
          listen();
        };
    }
  }
  show();
}

/* ---------- Phrases (inspirées d'earthworm) ---------- */
let sentenceLevel = "all";
function viewSentences() {
  const pool = SENTENCES.filter((s) => sentenceLevel === "all" || s.level === sentenceLevel);
  const todo = pool.filter((s) => !state.sentencesDone[s.en]);
  const s = (todo.length ? shuffle(todo) : shuffle(pool))[0];
  const words = s.en.split(" ");
  let tiles = shuffle(words.map((t, k) => ({ t, k })));
  // évite une phrase déjà dans le bon ordre
  if (tiles.every((x, k) => x.k === k) && words.length > 1) tiles = [...tiles.slice(1), tiles[0]];
  let answer = [];
  let checked = false;
  const doneCount = SENTENCES.filter((x) => state.sentencesDone[x.en]).length;

  app.innerHTML = `<div class="ex fade-in">
    <a class="back" href="#/">← Accueil</a>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:14px">
      <h1 style="font-size:34px">Phrases 🧩</h1>
      <span class="muted"><b>${doneCount}</b>/${SENTENCES.length} réussies</span>
    </div>
    <div class="filters" id="filters">
      ${["all", "A1", "A2", "B1"].map((l) => `<button data-l="${l}" class="${sentenceLevel === l ? "on" : ""}">${l === "all" ? "Tous niveaux" : l}</button>`).join("")}
    </div>
    <div class="card dict" style="text-align:left">
      <span class="prompt-label">Traduis en anglais</span> <span class="badge">${s.level}</span>
      <p class="sentence-fr">${esc(s.fr)}</p>
      <div class="answer-zone" id="zone"></div>
      <div class="bank" id="bank"></div>
      <div id="fb"></div>
      <div class="tools" style="justify-content:space-between">
        <button class="btn sm ghost" id="listen">🔊 Écouter (indice)</button>
        <span style="display:flex;gap:8px">
          <button class="btn sm ghost" id="reset">Effacer</button>
          <button class="btn primary" id="check">Vérifier</button>
        </span>
      </div>
    </div>
  </div>`;
  const zone = $("#zone"), bank = $("#bank");
  function paint() {
    zone.innerHTML = answer.map((x, n) => `<button class="tile" data-n="${n}">${esc(x.t)}</button>`).join("");
    bank.innerHTML = tiles
      .map((x, n) => `<button class="tile ${answer.includes(x) ? "used" : ""}" data-b="${n}">${esc(x.t)}</button>`)
      .join("");
  }
  paint();
  bank.onclick = (e) => {
    const b = e.target.closest("[data-b]");
    if (!b || checked) return;
    const x = tiles[+b.dataset.b];
    if (!answer.includes(x)) answer.push(x);
    paint();
  };
  zone.onclick = (e) => {
    const b = e.target.closest("[data-n]");
    if (!b || checked) return;
    answer.splice(+b.dataset.n, 1);
    paint();
  };
  $("#filters").onclick = (e) => {
    const b = e.target.closest("[data-l]");
    if (b) {
      sentenceLevel = b.dataset.l;
      viewSentences();
    }
  };
  $("#listen").onclick = () => speak(s.en);
  $("#reset").onclick = () => {
    if (checked) return;
    answer = [];
    paint();
  };
  $("#check").onclick = check;
  onKey((e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      checked ? viewSentences() : check();
    } else if (e.key === "Backspace" && !checked) {
      answer.pop();
      paint();
    }
  });
  function check() {
    if (checked) return viewSentences();
    if (answer.length < words.length) {
      $("#fb").innerHTML = `<div class="feedback bad"><span>Utilise tous les mots (${answer.length}/${words.length}).</span></div>`;
      return;
    }
    checked = true;
    const ok = norm(answer.map((x) => x.t).join(" ")) === norm(s.en);
    zone.classList.add(ok ? "good" : "bad");
    speak(s.en);
    if (ok) {
      state.sentencesDone[s.en] = true;
      save();
      addXp(15);
    }
    $("#fb").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}">
      <span>${ok ? "✅ Parfait !" : `❌ Bonne réponse : <b>${esc(s.en)}</b>`}</span>
      <button class="btn sm ${ok ? "good" : "bad"}" id="next">Phrase suivante <span class="kbd">↵</span></button></div>`;
    $("#check").textContent = "Suivante";
    $("#next").onclick = viewSentences;
  }
}

/* ---------- Progrès ---------- */
function viewProgress() {
  rollDay();
  const learned = ALL_WORDS.filter(isLearned).length;
  const seen = ALL_WORDS.filter((w) => ws(w.id)).length;
  const sentences = SENTENCES.filter((s) => state.sentencesDone[s.en]).length;
  const hard = ALL_WORDS.filter((w) => ws(w.id) && ws(w.id).ko > 0)
    .sort((a, b) => ws(b.id).ko - ws(b.id).ok - (ws(a.id).ko - ws(a.id).ok))
    .slice(0, 10);
  app.innerHTML = `<div class="fade-in">
    <h1 style="font-size:36px;margin-bottom:20px">Tes progrès 📈</h1>
    <div class="stat-grid">
      <div class="card stat"><b>🔥 ${state.streak}</b><span>jours de suite</span></div>
      <div class="card stat"><b>${state.xp}</b><span>XP au total</span></div>
      <div class="card stat"><b>${learned}<small class="muted" style="font-size:18px">/${ALL_WORDS.length}</small></b><span>mots appris (${seen} vus)</span></div>
      <div class="card stat"><b>${sentences}<small class="muted" style="font-size:18px">/${SENTENCES.length}</small></b><span>phrases réussies</span></div>
    </div>
    <div class="section-title"><h2>Par thème</h2></div>
    <div class="card">
      ${THEMES.map((t) => {
        const m = Math.round(mastery(wordsOf(t.id)) * 100);
        return `<a class="prog-row" href="#/theme/${t.id}" style="text-decoration:none">
          <span style="font-size:24px">${t.emoji}</span>
          <div><div class="name">${esc(t.name)}</div><div class="bar"><i style="width:${m}%"></i></div></div>
          <span class="pct">${m}%</span></a>`;
      }).join("")}
    </div>
    <div class="section-title"><h2>Mots difficiles</h2>${hard.length ? `<a class="btn sm dark" href="#/cards/review">Réviser</a>` : ""}</div>
    ${
      hard.length
        ? `<ul class="card word-list">${hard
            .map(
              (w) => `<li>${speakerBtn(w.en)}<div class="w"><b>${esc(w.en)}</b><span>${esc(w.fr)}</span></div>
              <span class="badge" style="background:var(--bad-soft);color:var(--bad)">${ws(w.id).ko} erreur${ws(w.id).ko > 1 ? "s" : ""}</span></li>`
            )
            .join("")}</ul>`
        : `<div class="card empty">Aucun mot difficile pour l'instant. 👌</div>`
    }
  </div>`;
}

/* ---------- Réglages ---------- */
function viewSettings() {
  const st = state.settings;
  app.innerHTML = `<div class="fade-in" style="max-width:720px">
    <h1 style="font-size:36px;margin-bottom:20px">Réglages ⚙️</h1>
    <div class="card settings">
      <div class="setting">
        <label for="engine">Voix<small>ElevenLabs donne une voix bien plus naturelle (utilise tes crédits)</small></label>
        <select id="engine">
          <option value="browser" ${st.voiceEngine !== "elevenlabs" ? "selected" : ""}>Voix du navigateur (gratuite)</option>
          <option value="elevenlabs" ${st.voiceEngine === "elevenlabs" ? "selected" : ""}>✨ ElevenLabs</option>
        </select>
      </div>
      <div id="elevenBox" ${st.voiceEngine === "elevenlabs" ? "" : "hidden"}>
        <div class="setting">
          <label for="elKey">Clé API ElevenLabs<small id="keyState">${
            getElevenKey() ? "✅ Clé enregistrée dans ce navigateur" : "Colle ta clé (elle commence par sk_)"
          }</small></label>
          <form id="keyForm" style="display:flex;gap:8px;flex-wrap:wrap">
            <input id="elKey" type="password" autocomplete="off" placeholder="${getElevenKey() ? "••••••••" : "sk_…"}"
              style="padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;min-width:180px" />
            <button class="btn sm dark" type="submit">Enregistrer</button>
            ${getElevenKey() ? `<button class="btn sm ghost" type="button" id="delKey">Supprimer</button>` : ""}
          </form>
        </div>
        <div class="setting">
          <label for="elVoice">ID de la voix<small>Trouve-le dans ElevenLabs → Voices</small></label>
          <input id="elVoice" value="${esc(st.elevenVoice || DEFAULT_ELEVEN_VOICE)}" autocomplete="off" spellcheck="false"
            style="padding:8px 12px;border-radius:10px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);font:inherit;min-width:220px" />
        </div>
        <p class="muted" style="margin:0;padding:0 20px 14px;font-size:13px">🔒 Ta clé reste uniquement dans ce navigateur : elle n'est jamais envoyée sur GitHub, seulement à ElevenLabs pour générer l'audio.</p>
      </div>
      <div class="setting">
        <label for="accent">Accent<small>Pour la voix du navigateur et la reconnaissance du micro</small></label>
        <select id="accent">
          <option value="en-US" ${st.accent === "en-US" ? "selected" : ""}>🇺🇸 Américain</option>
          <option value="en-GB" ${st.accent === "en-GB" ? "selected" : ""}>🇬🇧 Britannique</option>
        </select>
      </div>
      <div class="setting">
        <label for="rate">Vitesse de lecture<small id="rateVal">${st.rate.toFixed(1)}×</small></label>
        <input type="range" id="rate" min="0.5" max="1.3" step="0.1" value="${st.rate}" />
      </div>
      <div class="setting">
        <label>Tester la voix<small>${
          useEleven() ? "Voix ElevenLabs active" : canSpeak ? "Voix du navigateur active" : "Synthèse vocale indisponible dans ce navigateur"
        }</small></label>
        <button class="btn sm" id="test">🔊 « Hello, nice to meet you! »</button>
      </div>
      <div class="setting">
        <label for="goal">Objectif quotidien<small>XP à gagner chaque jour</small></label>
        <select id="goal">
          ${[20, 50, 100, 200].map((g) => `<option value="${g}" ${st.goal === g ? "selected" : ""}>${g} XP</option>`).join("")}
        </select>
      </div>
      <div class="setting">
        <label>Réinitialiser<small>Efface toute ta progression sur cet appareil</small></label>
        <button class="btn sm bad" id="reset">Tout effacer</button>
      </div>
    </div>
    <p class="muted" style="margin-top:20px;font-size:14px">Ta progression est enregistrée uniquement dans ce navigateur. Projet open source inspiré de
      <a href="https://github.com/RealKai42/qwerty-learner" target="_blank" rel="noopener">qwerty-learner</a> et
      <a href="https://github.com/cuixueshe/earthworm" target="_blank" rel="noopener">earthworm</a>.</p>
  </div>`;
  $("#engine").onchange = (e) => {
    st.voiceEngine = e.target.value;
    save();
    viewSettings();
    if (st.voiceEngine === "elevenlabs" && !getElevenKey()) $("#elKey").focus();
  };
  $("#keyForm").onsubmit = (e) => {
    e.preventDefault();
    const k = $("#elKey").value.trim();
    if (!k) return;
    setElevenKey(k);
    audioCache.clear();
    toast("Clé enregistrée");
    viewSettings();
    speak("Hello, nice to meet you!");
  };
  const del = $("#delKey");
  if (del)
    del.onclick = () => {
      setElevenKey("");
      audioCache.clear();
      toast("Clé supprimée");
      viewSettings();
    };
  $("#elVoice").onchange = (e) => {
    st.elevenVoice = e.target.value.trim() || DEFAULT_ELEVEN_VOICE;
    save();
    speak("Hello, nice to meet you!");
  };
  $("#accent").onchange = (e) => {
    st.accent = e.target.value;
    save();
    speak("Hello, nice to meet you!");
  };
  $("#rate").oninput = (e) => {
    st.rate = +e.target.value;
    $("#rateVal").textContent = `${st.rate.toFixed(1)}×`;
    save();
  };
  $("#test").onclick = () => speak("Hello, nice to meet you!");
  $("#goal").onchange = (e) => {
    st.goal = +e.target.value;
    save();
    renderChips();
  };
  $("#reset").onclick = () => {
    if (confirm("Effacer toute ta progression ? Cette action est définitive.")) {
      state = structuredClone(DEFAULT);
      save();
      renderChips();
      toast("Progression effacée");
      viewSettings();
    }
  };
}

/* ================= Routeur ================= */
const routes = {
  "": viewHome,
  theme: viewTheme,
  cards: viewCards,
  quiz: viewQuiz,
  dictation: viewDictation,
  speak: viewSpeak,
  sentences: viewSentences,
  progress: viewProgress,
  settings: viewSettings,
};
function render() {
  const [, name = "", param] = location.hash.replace(/^#/, "").split("/");
  const view = routes[name] || viewHome;
  keyHandler = null;
  stopSpeech();
  view(param);
  const navKey = ["sentences", "progress", "settings"].includes(name) ? name : name === "" || name === "theme" ? "home" : null;
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === navKey));
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);
renderChips();
render();
