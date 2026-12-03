// Тохиргоо ба дасгалын түүх: утсан дээр localStorage-д хадгална.

const SETTINGS_KEY = "ud.settings.v1";
const HISTORY_KEY = "ud.history.v1";
const TERMS_KEY = "ud.terms.v1";

export const DEFAULTS = {
  level: "normal", exercise: "squat", reps: 10, hold: 30, sets: 3, rest: 60, free_mode: false, auto_detect: false,
  sound: true, source: "camera", camera: "user", mirror: true, theme: "light", compute: "auto",
};

// Бэлтгэлийн түвшин: нэр, хэнд, (давталт, сет, амралт), техникийн шалгуур. Компьютерын хувилбарын start.py-тай ижил.
// hold (3.5): планкийн нэг сетэд барих секунд.
export const LEVELS = {
  easy: { name: "Анхан шат", who: "Дасгалаа дөнгөж эхэлж буй эсвэл бэртлээс сэргэж буй үед.", goal: [8, 2, 60],
          hold: 20, rule: "Уян", angles: "Өвдөг 110°, тохой 100° хүртэл нугарахад тооцогдоно" },
  normal: { name: "Дунд шат", who: "Тогтмол дасгал хийдэг хүмүүст.", goal: [10, 3, 60],
            hold: 30, rule: "Стандарт", angles: "Өвдөг 100°, тохой 90° хүртэл нугарна" },
  strict: { name: "Ахисан шат", who: "Техникээ төгөлдөржүүлэхийг зорьж буй тамирчдад.", goal: [15, 4, 90],
            hold: 45, rule: "Нарийн", angles: "Өвдөг 90°, тохой 80°, нуруу босоо, тайван хэмнэл" },
};

// hold: true = хугацаа барих дасгал (3.5, планк): «давталт» нь барьсан секунд, зорилго нь settings.hold.
export const EXERCISES = {
  squat: { name: "Суулт", short: "Суулт", sub: "Squat · гүн, нурууны байрлал, өвдөг", joint: "өвдөг" },
  pushup: { name: "Гар дээр суниалт", short: "Суниалт", sub: "Push-up · тохойн өнцөг, биеийн шулуун байдал",
            joint: "тохой" },
  plank: { name: "Планк", short: "Планк", sub: "Plank · барих хугацаа, биеийн шулуун байдал",
           joint: "биеийн шугам", hold: true },
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* хадгалах зай байхгүй эсвэл хориотой: апп ажилласаар байна */ }
}

function clean(raw) {
  const s = { ...DEFAULTS, ...(raw && typeof raw === "object" ? raw : {}) };
  const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
  s.level = s.level in LEVELS ? s.level : DEFAULTS.level;
  s.exercise = s.exercise in EXERCISES ? s.exercise : DEFAULTS.exercise;
  s.reps = num(s.reps, 1, 50, DEFAULTS.reps);
  s.hold = num(s.hold, 5, 600, DEFAULTS.hold);
  s.sets = num(s.sets, 1, 10, DEFAULTS.sets);
  s.rest = num(s.rest, 10, 300, DEFAULTS.rest);
  s.source = s.source === "demo" ? "demo" : "camera";
  s.camera = s.camera === "environment" ? "environment" : "user";
  s.theme = s.theme === "dark" ? "dark" : "light";
  s.compute = s.compute === "cpu" ? "cpu" : "auto";
  for (const k of ["free_mode", "auto_detect", "sound", "mirror"]) s[k] = !!s[k];
  return s;
}

export const settings = clean(read(SETTINGS_KEY, null));
// Туршилтад (android/ci_emulator_test.sh): ?demo=1 бол камергүй демо горимоор, ?demo=0 бол камераар эхэлнэ
export const QUERY = new URLSearchParams(location.search);
if (QUERY.has("demo")) settings.source = QUERY.get("demo") === "1" ? "demo" : "camera";

export function saveSettings() {
  write(SETTINGS_KEY, settings);
}

/** Түвшин сонгоход шалгуур + давталт, сет, амралт нэг дор тохирно. */
export function applyLevel(level) {
  const [reps, sets, rest] = LEVELS[level].goal;
  Object.assign(settings, { level, reps, hold: LEVELS[level].hold, sets, rest, free_mode: false });
  saveSettings();
}

export function loadHistory() {
  const list = read(HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

/** items: mobile.summary()-ийн жагсаалт (дасгал бүрээр). Шинэ нь эхэндээ, хамгийн ихдээ 200 бичлэг. */
export function addHistory(items, seconds) {
  if (!items.length) return null;
  const record = { when: new Date().toISOString(), seconds: Math.round(seconds), items };
  write(HISTORY_KEY, [record, ...loadHistory()].slice(0, 200));
  return record;
}

export function clearHistory() {
  write(HISTORY_KEY, []);
}

/** when (ISO мөр)-оор нэг бичлэг. Олдохгүй бол null. */
export function findRecord(when) {
  return loadHistory().find((r) => r.when === when) || null;
}

/**
 * 3.5: дасгалыг өмнөх ижил дасгалтай харьцуулна (компьютерын history.compare_with_history-тэй ижил дүрэм).
 * older: энэ дасгалаас өмнөх бичлэгүүд (шинэ нь эхэндээ). Буцаах: {previous: {when, ...item} | null, newBest}.
 * Шинэ дээд амжилт = өмнөх бүх дасгалаас нарийвчлал (minReps-ээс цөөн давталттайг тооцохгүй) эсвэл зөв давталтын
 * тоогоор давсан.
 */
export function compareWithHistory(older, item, minReps = 3) {
  const past = [];
  for (const r of older) {
    for (const it of r.items || []) if (it.exercise === item.exercise) past.push({ when: r.when, ...it });
  }
  if (!past.length) return { previous: null, newBest: false };
  const counted = past.filter((p) => p.reps >= minReps);
  const bestAcc = counted.length ? Math.max(...counted.map((p) => p.accuracy)) : null;
  const bestCorrect = Math.max(...past.map((p) => p.correct));
  const accBest = item.reps >= minReps && bestAcc !== null && item.accuracy > bestAcc;
  return { previous: past[0], newBest: accBest || item.correct > bestCorrect };
}

// ---- Үйлчилгээний нөхцөл ба нууцлал (terms.js) -----------------------------------------------------------------------
// {version, at}: аль хувилбарыг хэзээ зөвшөөрсөн. localStorage ажиллахгүй үед ч (хувийн горим) энэ удаагийн нээлтэд
// санахын тулд санах ойд давхар барина.
let terms = read(TERMS_KEY, null);

/** Нөхцөлийн энэ хувилбарыг зөвшөөрсөн бол {version, at}, үгүй бол null. */
export function termsAccepted(version) {
  return terms && typeof terms === "object" && terms.version === version ? terms : null;
}

export function acceptTerms(version) {
  terms = { version, at: new Date().toISOString() };
  write(TERMS_KEY, terms);
}

/** Аппын утсанд хадгалсан бүх зүйлийг (тохиргоо, түүх, зөвшөөрөл) устгана. Дуудсаны дараа хуудсыг дахин ачаална. */
export function wipeAll() {
  terms = null;
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const key of keys) if (key && key.startsWith("ud.")) localStorage.removeItem(key);
  } catch { /* хадгалах сан байхгүй: устгах зүйл ч алга */ }
}
