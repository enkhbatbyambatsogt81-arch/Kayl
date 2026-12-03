// Ухаалаг дасгалжуулагч — утасны хувилбарын үндсэн хэсэг: хуудсууд ба тэдгээрийн хооронд шилжих.
// Хуудас бүр хаягийн # хэсгээр ялгагдана, тиймээс Android-ын «Буцах» товч өмнөх хуудас руу аваачна.
// Ижил код Android апп (APK), iPhone (Safari / нүүр дэлгэцэнд нэмсэн вэб апп) болон хөтөч дээр ажиллана (platform.js).

import * as audio from "./audio.js";
import * as engine from "./engine.js";
import { FIGURES, ICONS } from "./figures.js";
import * as platform from "./platform.js";
import { EXERCISES, LEVELS, QUERY, acceptTerms, applyLevel, clearHistory, compareWithHistory, findRecord, loadHistory,
         saveSettings, settings, termsAccepted, wipeAll } from "./store.js";
import { HIGHLIGHTS, SECTIONS, TERMS_UPDATED, TERMS_VERSION } from "./terms.js";
import { mountWorkout } from "./workout.js";

const screen = document.getElementById("screen");
const tabs = document.getElementById("tabs");
const TABS = [["start", "Эхлэх", ICONS.start], ["settings", "Тохиргоо", ICONS.settings],
              ["history", "Түүх", ICONS.history], ["help", "Заавар", ICONS.help]];
const STEPS = ["welcome", "level", "exercise"];

let workout = null;       // идэвхтэй дасгалын дэлгэц
let lastResult = null;    // {items, record}: дүнгийн хуудсанд
let lastRoute = { name: "", step: "" };
let confirmClear = false;
let agreed = false;       // зөвшөөрлийн хуудасны чагт (хараахан «Үргэлжлүүлэх» дараагүй)
let confirmWipe = false;
let moves = 0;            // апп дотор хэдэн удаа хуудас сольсон: «Буцах» товч хаашаа буцахыг шийдэхэд
let historyFilter = "all";   // Түүх хуудасны шүүлтүүр: all эсвэл дасгалын нэр (squat, pushup, ...)

// Туршилтын горим (?selftest=1, ci_emulator_test.sh) зөвшөөрлийн хуудсыг алгасна: эмулятор товч дарж чадахгүй
const SELFTEST = QUERY.get("selftest") === "1";
/** Нөхцөлийн одоогийн хувилбарыг хараахан зөвшөөрөөгүй: аль ч хуудасны оронд зөвшөөрлийн хуудсыг харуулна. */
const needConsent = () => !SELFTEST && !termsAccepted(TERMS_VERSION);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;

function applyTheme() {
  document.documentElement.dataset.theme = settings.theme;
  document.querySelector('meta[name="theme-color"]').content = settings.theme === "dark" ? "#141414" : "#ffffff";
  syncBars();
}

/** Android-ын дээд / доод самбарын өнгө: дасгалын дэлгэц (хар) ба харанхуй горимд бараан. */
function syncBars() {
  try {
    window.AndroidApp?.setTheme(settings.theme === "dark" || (route().name === "workout" && !needConsent()));
  } catch { /* хөтөч дээр ажиллаж байгаа үед байхгүй */ }
}

function route() {
  const [name = "start", arg = ""] = location.hash.replace(/^#\/?/, "").split("/");
  const known = ["start", "workout", "summary", "settings", "history", "help", "terms", "record"];
  let decoded = arg;
  try { decoded = decodeURIComponent(arg); } catch { /* буруу кодчилол: байгаагаар нь */ }
  return { name: known.includes(name) ? name : "start", step: STEPS.includes(arg) ? arg : "welcome", arg: decoded };
}

function go(hash, replace = false) {
  if (replace) location.replace(hash);
  else location.hash = hash;
}

const themeToggle = () => `<button class="theme-toggle" data-act="theme" aria-label="Цайвар / харанхуй горим">
  <span class="knob">${settings.theme === "dark" ? ICONS.moon : ICONS.sun}</span></button>`;

// ---- Хуудсууд -----------------------------------------------------------------------------------------------------
function startPage(step) {
  const index = STEPS.indexOf(step);
  const top = step === "welcome"
    ? `<div class="brand">Ухаалаг дасгалжуулагч</div><div class="grow"></div>`
    : `<button class="btn ghost small" data-act="back">${ICONS.back} Буцах</button>
       <div class="grow"><div class="steps"><div class="bars">${[0, 1, 2].map((i) =>
         `<i class="${i < index ? "on" : ""}"></i>`).join("")}</div><span>Алхам ${index} / 3</span></div></div>`;
  let body = "", note = "", button = `Үргэлжлүүлэх ${ICONS.next}`;
  if (step === "welcome") {
    button = `Эхлэх ${ICONS.next}`;
    body = `<div class="welcome">
      <div><div class="label">Тавтай морилно уу</div>
        <h1>Дасгал бүрээ<br>зөв техникээр</h1>
        <p class="sub">Камер таны хөдөлгөөнийг бодит хугацаанд шинжилж, давталтыг тоолж, техникийн алдааг тэр даруй
        сануулна.</p></div>
      <div class="pic inset">${FIGURES.squat}</div></div>`;
  } else if (step === "level") {
    note = "Түвшнээ «Тохиргоо»-ноос хүссэн үедээ өөрчилж болно.";
    body = `<h2 class="title">Бэлтгэлийн түвшингээ сонгоно уу</h2>
      <p class="sub">Түвшин нь давталт, сетийн тоо болон техникийн шалгуурын нарийвчлалыг тодорхойлно.</p>
      <div class="choices">${Object.entries(LEVELS).map(([key, lv]) => `
        <button class="choice ${settings.level === key ? "on" : ""}" data-act="level" data-key="${key}">
          <span class="mark">✓</span>
          <h3>${lv.name}${key === "normal" ? '<span class="pill">Зөвлөмж</span>' : ""}</h3>
          <p class="who">${lv.who}</p>
          <div class="facts"><span>Сет × давталт <b>${lv.goal[1]} × ${lv.goal[0]}</b></span>
            <span>Планк <b>${lv.goal[1]} × ${lv.hold} сек</b></span>
            <span>Амралт <b>${lv.goal[2]} сек</b></span><span>Шалгуур <b>${lv.rule}</b></span></div>
          <p class="angles">${lv.angles}</p>
        </button>`).join("")}</div>`;
  } else {
    note = settings.source === "demo" ? "Демо горим: камергүйгээр зохиомол хүн дасгал хийнэ."
                                      : "Утсаа тогтвортой тавиад, бүтэн биеэ харагдахаар зогсоорой.";
    body = `<h2 class="title">Дасгалаа сонгоно уу</h2>
      <p class="sub">Дасгалын явцад ч өөрчлөх боломжтой.</p>
      <div class="choices">${Object.entries(EXERCISES).map(([key, ex]) => `
        <button class="choice exercise ${settings.exercise === key ? "on" : ""}" data-act="exercise" data-key="${key}">
          <span class="mark">✓</span>
          <span class="pic inset">${FIGURES[key]}</span>
          <span><h3>${ex.name}</h3><p class="desc">${ex.sub}</p></span>
        </button>`).join("")}</div>`;
  }
  return `<div class="topbar">${top}${themeToggle()}</div>${body}
    <div class="footer">${note ? `<p class="note">${note}</p>` : ""}
      <button class="btn primary big" data-act="next">${button}</button></div>`;
}

const seg = (name, value, options) => `<div class="seg">${options.map(([key, label]) =>
  `<button class="${String(value) === String(key) ? "on" : ""}" data-act="set" data-name="${name}" data-value="${key}">
     ${label}</button>`).join("")}</div>`;
const toggle = (name, on) => `<button class="switch ${on ? "on" : ""}" data-act="toggle" data-name="${name}"
  role="switch" aria-checked="${on}"></button>`;
const stepper = (name, value, unit = "") => `<div class="stepper">
  <button data-act="step" data-name="${name}" data-dir="-1" aria-label="Хасах">−</button>
  <output>${value}${unit}</output>
  <button data-act="step" data-name="${name}" data-dir="1" aria-label="Нэмэх">+</button></div>`;

function settingsPage() {
  const s = settings;
  const goalOff = s.free_mode ? "off" : "";
  const camOff = s.source === "demo" ? "off" : "";
  return `<div class="topbar"><div><h2 class="title">Тохиргоо</h2></div><div class="grow"></div>${themeToggle()}</div>
    <div class="group"><span class="label">ДАСГАЛ</span><div class="rows">
      <div class="row col"><div class="name">Дасгал</div>
        ${seg("exercise", s.exercise, Object.entries(EXERCISES).map(([k, e]) => [k, e.short]))}</div>
      <div class="row col"><div class="name">Түвшин<small>${LEVELS[s.level].angles}</small></div>
        ${seg("level", s.level, Object.entries(LEVELS).map(([k, l]) => [k, l.name]))}</div>
      <div class="row"><div class="name">Дасгалыг автоматаар таних<small>Зогсож байвал суулт, гар дээрээ тулбал
        суниалт гэж өөрөө солино. Планкийг сонгосон үед солихгүй</small></div>${toggle("auto_detect", s.auto_detect)}</div>
    </div></div>
    <div class="group"><span class="label">ЗОРИЛГО</span><div class="rows">
      <div class="row"><div class="name">Чөлөөт горим<small>Зорилго, сет, амралтгүй: зөвхөн тоолж шалгана</small></div>
        ${toggle("free_mode", s.free_mode)}</div>
      <div class="row ${goalOff}"><div class="name">Нэг сетэд</div>${stepper("reps", s.reps, " давталт")}</div>
      <div class="row ${goalOff}"><div class="name">Планк барих<small>Нэг сетэд, секундээр</small></div>
        ${stepper("hold", s.hold, " сек")}</div>
      <div class="row ${goalOff}"><div class="name">Сетийн тоо</div>${stepper("sets", s.sets)}</div>
      <div class="row ${goalOff}"><div class="name">Сет хоорондын амралт</div>${stepper("rest", s.rest, " сек")}</div>
    </div></div>
    <div class="group"><span class="label">КАМЕР БА ДУУ</span><div class="rows">
      <div class="row col"><div class="name">Эх үүсвэр<small>Демо: камергүйгээр зохиомол хүн зөв ба алдаатай
        давталт хийж буйг үзүүлнэ</small></div>
        ${seg("source", s.source, [["camera", "Камер"], ["demo", "Демо (камергүй)"]])}</div>
      <div class="row col ${camOff}"><div class="name">Камер</div>
        ${seg("camera", s.camera, [["user", "Урд (дэлгэц талын)"], ["environment", "Ар"]])}</div>
      <div class="row ${camOff}"><div class="name">Толин дүрс<small>Урд камерын дүрсийг толь шиг харуулна</small></div>
        ${toggle("mirror", s.mirror)}</div>
      <div class="row"><div class="name">Дуут дохио<small>Тоолол, зөв / алдаатай давталт, сет дуусах</small></div>
        ${toggle("sound", s.sound)}</div>
      <div class="row col ${camOff}"><div class="name">Тооцоолол<small>${engine.state.gpuFailed
        ? "Өмнөх удаа видео картаар ажиллаж чадаагүй тул «Процессор» руу шилжсэн."
        : "Авто: видео картаар (хурдан). Араг яс буруу зурагдах эсвэл гацах үед «Процессор»-ыг сонгоно"}</small></div>
        ${seg("compute", s.compute, [["auto", "Авто"], ["cpu", "Процессор"]])}</div>
    </div></div>
    <div class="footer"><button class="btn primary big" data-act="workout">Эхлэх ${ICONS.start}</button></div>
    <p class="version">Ухаалаг дасгалжуулагч · v${engine.state.info ? engine.state.info.version : "…"} · ${platform.NAME}</p>`;
}

// ---- Дүн ба түүх ---------------------------------------------------------------------------------------------------
// Планк (3.5): «давталт» нь барьсан секунд, «зөв» нь зөв байрлалд барьсан секунд (mobile.py summary-д hold: true).
const isHold = (it) => !!it.hold || it.exercise === "plank";
const clock = (sec) => {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const two = (n) => String(n).padStart(2, "0");
const fmtDate = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
const exName = (key, fallback) => (EXERCISES[key] ? EXERCISES[key].name : fallback || key);

/** Өмнөх ижил дасгалтай харьцуулсан мөр (компьютерын хувилбарын дүнгийн хуудастай ижил): ахиц харагдвал урам өгнө. */
function compareRow(s, older) {
  const { previous: prev, newBest } = compareWithHistory(older, s);
  const short = exName(s.exercise, s.name).toLowerCase();
  if (!prev) {
    return `<div class="compare card"><span class="trend first">${ICONS.flag}</span><div class="what">
      <b>Энэ таны анхны ${esc(short)} дасгал</b><small>Дараагийн удаа үр дүнгээ энд харьцуулж харна.</small></div></div>`;
  }
  const acc = Math.round(s.accuracy * 100), pacc = Math.round(prev.accuracy * 100), diff = acc - pacc;
  const [arrow, cls] = diff > 0 ? ["▲", "up"] : diff < 0 ? ["▼", "down"] : ["=", "same"];
  const change = diff ? `${diff > 0 ? "+" : "−"}${Math.abs(diff)} пункт` : "өөрчлөлтгүй";
  const note = diff > 0 ? "Ахиц гарч байна, үргэлжлүүлээрэй!"
    : diff < 0 ? "Доорх зөвлөмжийг анхаарвал дараагийн удаа сайжирна." : "Тогтвортой байна.";
  const d = new Date(prev.when);
  const was = isHold(prev) ? `${clock(prev.reps)} барьсан, ${clock(prev.correct)} нь зөв байрлалд`
    : `${prev.reps} давталт, ${prev.correct} зөв`;
  return `<div class="compare card"><span class="trend ${cls}">${arrow}</span><div class="what">
      ${newBest ? '<span class="best">★ Шинэ дээд амжилт</span>' : ""}
      <b>${isHold(s) ? "Зөв байрлал" : "Нарийвчлал"}: өмнөх удаа ${pacc}%, одоо ${acc}% (${change})</b>
      <small>Өмнөх ${esc(short)} (${two(d.getMonth() + 1)}/${two(d.getDate())}): ${was}. ${note}</small></div></div>`;
}

/** Нэг дасгалын дүн. older: энэ дасгалаас өмнөх бичлэгүүд (харьцуулалтад). */
function summaryCard(s, older) {
  const hold = isHold(s);
  const all = s.correct === s.reps;
  const fixes = [...s.issues, ...s.warnings];
  const stats = hold
    ? `<div class="stat inset"><b>${clock(s.reps)}</b><span>барьсан хугацаа</span></div>
       <div class="stat inset"><b>${clock(s.correct)}</b><span>зөв байрлалд</span></div>
       <div class="stat inset"><b>${pct(s.accuracy)}</b><span>зөв байрлал</span></div>`
    : `<div class="stat inset"><b>${s.correct}/${s.reps}</b><span>зөв давталт</span></div>
       <div class="stat inset"><b>${pct(s.accuracy)}</b><span>нарийвчлал</span></div>
       <div class="stat inset"><b>${Math.round(s.avg_score)}</b><span>дундаж оноо</span></div>`;
  const banner = hold
    ? (all ? "Бүх хугацаанд биеэ шулуун барьсан. Сайн байна!"
      : `${clock(s.reps - s.correct)} хугацаанд байрлал алдагдсан.`)
    : (all ? "Бүх давталт зөв. Сайн байна!" : `${s.reps - s.correct} давталтад засах зүйл байна.`);
  const detail = hold
    ? `<span class="label">СЕТ БҮРИЙН ХУГАЦАА</span>
      <div class="dots wide">${s.sets.map(([n, c]) =>
        `<i class="${c >= 0.8 * n ? "" : "bad"}">${clock(n)}</i>`).join("")}</div>
      <p class="sub" style="font-size:13px">${s.sets.map(([n, c], i) =>
        `Сет ${i + 1}: ${clock(c)} / ${clock(n)} зөв`).join(" · ")}</p>`
    : `<span class="label">ДАВТАЛТ БҮРИЙН ОНОО</span>
      <div class="dots">${s.rep_scores.map((score, i) =>
        `<i class="${s.rep_correct[i] ? "" : "bad"}">${score}</i>`).join("")}</div>
      <p class="sub" style="font-size:13px">${s.sets.length > 1 ? s.sets.map(([n, c], i) =>
        `Сет ${i + 1}: ${c}/${n}`).join(" · ") + " · " : ""}Дундаж ${s.avg_duration.toFixed(1)} с / давталт</p>`;
  return `<div class="section">
    <h3>${esc(s.name)} · ${LEVELS[s.level] ? LEVELS[s.level].name : ""}</h3>
    <div class="stats">${stats}</div>
    ${compareRow(s, older)}
    <div class="banner ${all ? "good" : "warn"}">${banner}</div>
    <div class="card" style="margin-top:12px">${detail}</div>
    ${fixes.length ? `<div class="card" style="margin-top:12px"><span class="label">ЗАСАХ ЗҮЙЛС</span>
      <div style="margin-top:8px">${fixes.map((f) => `<div class="issue">
        <h4>${esc(f.title)}<span>${hold ? `${f.count} сек` : `${f.count} удаа`}</span></h4>
        ${f.tip ? `<p>${esc(f.tip)}</p>` : ""}</div>`).join("")}
      </div></div>` : ""}
  </div>`;
}

/** record: түүхэнд хадгалсан бичлэг (эсвэл хадгалж чадаагүй бол null). Түүнээс өмнөх бичлэгүүдтэй харьцуулна. */
function resultSections(items, record) {
  const older = loadHistory().filter((r) => !record || r.when < record.when);
  return items.map((s) => summaryCard(s, older)).join("");
}

function summaryPage() {
  return `<div class="topbar"><div><h2 class="title">Дасгалын дүн</h2></div><div class="grow"></div>${themeToggle()}</div>
    ${resultSections(lastResult.items, lastResult.record)}
    <div class="footer">
      <button class="btn primary big" data-act="workout">Дахин хийх</button>
      <button class="btn big" data-act="home">Эхлэл рүү</button></div>`;
}

/** Түүхээс нээсэн өмнөх дасгалын бүрэн дүн (#/record/<огноо>). */
function recordPage(record) {
  return `<div class="topbar"><button class="btn ghost small" data-act="leaveRecord">${ICONS.back} Түүх</button>
      <div class="grow"></div>${themeToggle()}</div>
    <h2 class="title">Дасгалын дүн</h2>
    <p class="sub">${fmtDate(record.when)} · ${clock(record.seconds)} үргэлжилсэн</p>
    ${resultSections(record.items, record)}`;
}

const WEEKDAYS = ["Ня", "Да", "Мя", "Лх", "Пү", "Ба", "Бя"];   // getDay(): 0 = ням

/** Сүүлийн 7 хоногийн багана: «Бүгд» бол өдөр бүрийн дасгалын хугацаа, дасгал сонгосон бол зөв / алдаатай. */
function weekChart(filter, shown) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date(today);
    start.setDate(today.getDate() - i);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    const inDay = shown.filter(({ r }) => {
      const t = new Date(r.when).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
    let good = 0, bad = 0;
    if (filter === "all") {
      good = inDay.reduce((n, { r }) => n + (r.seconds || 0), 0);
    } else {
      for (const { items } of inDay) for (const it of items) { good += it.correct; bad += it.reps - it.correct; }
    }
    days.push({ good, bad, total: good + bad, wd: WEEKDAYS[start.getDay()], today: i === 0 });
  }
  const max = Math.max(1, ...days.map((d) => d.total));
  const hold = filter !== "all" && EXERCISES[filter]?.hold;
  const value = (d) => (!d.total ? "" : filter === "all"
    ? (d.total < 60 ? `${Math.round(d.total)} с` : `${Math.round(d.total / 60)} мин`)
    : hold ? clock(d.total) : String(d.total));
  const caption = filter === "all" ? "Өдөр бүрийн дасгалын хугацаа"
    : hold ? "Өдөр бүр барьсан хугацаа" : "Өдөр бүрийн давталт";
  const legend = filter === "all" ? ""
    : `<span class="legend"><i class="good"></i>${hold ? "зөв байрлал" : "зөв"}<i class="bad"></i>алдаатай</span>`;
  return `<div class="card week">
    <div class="week-head"><span class="label">СҮҮЛИЙН 7 ХОНОГ</span>${legend}</div>
    <p class="caption">${caption}</p>
    <div class="bars">${days.map((d) => `<div class="day ${d.today ? "today" : ""}">
      <span class="val">${value(d)}</span>
      <div class="col">${d.total ? `<i class="${filter === "all" ? "time" : "good"}" style="height:${(d.good / max) * 100}%"></i>
        <i class="bad" style="height:${(d.bad / max) * 100}%"></i>` : '<i class="none"></i>'}</div>
      <span class="wd">${d.wd}</span></div>`).join("")}</div>
  </div>`;
}

function historyPage() {
  const records = loadHistory();
  const f = historyFilter;
  const shown = records.map((r) => ({ r, items: f === "all" ? r.items : r.items.filter((it) => it.exercise === f) }))
    .filter((x) => x.items.length);
  const weekAgo = Date.now() - 7 * 86400e3;
  const week = shown.filter(({ r }) => new Date(r.when).getTime() >= weekAgo);
  const items = week.flatMap((x) => x.items);
  const reps = items.reduce((n, it) => n + it.reps, 0), correct = items.reduce((n, it) => n + it.correct, 0);
  let tiles;
  if (f === "all") {
    const secs = week.reduce((n, { r }) => n + (r.seconds || 0), 0);
    const acc = items.length ? items.reduce((n, it) => n + it.accuracy, 0) / items.length : null;
    tiles = [[week.length, "дасгал (7 хоног)"], [clock(secs), "нийт хугацаа"], [acc === null ? "–" : pct(acc), "нарийвчлал"]];
  } else if (EXERCISES[f]?.hold) {
    tiles = [[week.length, "дасгал (7 хоног)"], [clock(reps), "барьсан хугацаа"],
             [reps ? pct(correct / reps) : "–", "зөв байрлал"]];
  } else {
    tiles = [[week.length, "дасгал (7 хоног)"], [reps, "давталт"], [reps ? pct(correct / reps) : "–", "нарийвчлал"]];
  }
  const detail = (it) => (isHold(it) ? `${clock(it.reps)} · зөв байрлалд ${clock(it.correct)}`
    : `${it.correct}/${it.reps} зөв · оноо ${Math.round(it.avg_score)}`);
  const rows = shown.flatMap(({ r, items: list }) => list.map((it) => `<button class="record" data-act="record"
      data-when="${esc(r.when)}" aria-label="${esc(it.name)}: дүнг харах">
    <div class="what"><b>${esc(it.name)}</b><small>${fmtDate(r.when)} · ${detail(it)}</small></div>
    <div class="acc">${pct(it.accuracy)}</div><span class="chev">${ICONS.chevron}</span></button>`));
  const filters = [["all", "Бүгд"], ...Object.entries(EXERCISES).map(([k, e]) => [k, e.short])];
  const head = `<div class="topbar"><div><h2 class="title">Түүх</h2></div><div class="grow"></div>${themeToggle()}</div>`;
  if (!records.length) {
    return `${head}<p class="empty">Одоогоор дасгал алга.<br>Эхний дасгалаа хийгээд энд дүнгээ хараарай.</p>`;
  }
  return `${head}
    <div class="seg filter">${filters.map(([k, label]) =>
      `<button class="${k === f ? "on" : ""}" data-act="hfilter" data-value="${k}">${label}</button>`).join("")}</div>
    <div class="stats">${tiles.map(([v, label]) => `<div class="stat inset"><b>${v}</b><span>${label}</span></div>`).join("")}</div>
    ${weekChart(f, shown)}
    ${rows.length ? `<div class="section"><h3>Өмнөх дасгалууд</h3><div class="rows">${rows.join("")}</div></div>`
      : '<p class="empty">Энэ дасгалаар түүх алга.</p>'}
    <div class="footer"><button class="btn" data-act="clear">${confirmClear ? "Дахин дарж баталгаажуулна уу"
      : "Түүхийг арилгах"}</button></div>`;
}

const HELP = [
  ["Утсаа хэрхэн байрлуулах вэ", [
    "Утсаа ширээ, тавиур эсвэл хананд налуулж тогтвортой тавина. Гартаа барьж болохгүй.",
    "Утаснаас 2–3 метр зайд зогсож, толгойноос хөл хүртэл бүтэн харагдана.",
    "Суулт: хажуугаараа зогсвол хамгийн нарийн (гүн, их бие, өсгий). Урдаасаа зогсвол өвдөг дотогш орохыг шалгана.",
    "Гар дээр суниалт: заавал хажуугаараа. Утсаа шалнаас 30–60 см өндөрт, хэвтээ байрлалаар тавибал биеэ бүтэн багтаахад амар.",
    "Планк: суниалттай адил хажуугаараа, утсаа шалнаас 30–60 см өндөрт хэвтээ тавина. Тохой эсвэл тэнийлгэсэн гар дээрээ тулж болно.",
    "Гэрэлтэй, ар тал энгийн байвал илүү тогтвортой ажиллана.",
  ]],
  ["Дасгал хэрхэн явагддаг вэ", [
    "Бэлтгэл: дэлгэцийн голд шалгах жагсаалт гарна. Бүгд ✓ болоод 1 секунд хөдөлгөөнгүй байхад 3-2-1 тоолол эхэлнэ.",
    "Дасгал: давталт бүрийн дараа дуу гарна (өсөх ая = зөв, буух ая = алдаатай). Зорилтот гүнд хүрэхэд богино «бип» гарна.",
    "Сет дуусахад амралтын цаг явна. «Алгасах» дарж дараагийн сетээ шууд эхлүүлж болно.",
    "Давталт бүр 0–100 оноо авна: алдаа бүр −20, бүрэн босоогүй −15, гүехэн −15…−45, сануулга (хэт хурдан, хөлийн байрлал) −10.",
    "Сетийн дундуур кадраас 5 секундээс удаан гарвал дасгал түр зогсоно; буцаж ирээд эхлэх байрлалдаа зогсоход үргэлжилнэ.",
    "Планк: давталтын оронд барьсан секундийг тоолно. Бие шулуун (мөр-хонго-шагай ≥ 165°), өвдөг тэнийсэн секунд бүр «зөв». " +
      "Хэлбэр алдагдахад буух ая, засагдахад өсөх ая гарна. Шалан дээр хэвтэх, өвдөг дээрээ суух эсвэл босоход хугацаа зогсоно.",
  ]],
  ["Товчлуурууд", [
    "✕ : дасгалаас гарах (давталт хийсэн бол дүнгээ харах эсэхийг асууна).",
    "Суулт / Суниалт / Планк : дасгалаа солих. ⟳ : урд / ар камер солих. Чанга яригч : дуу асаах / унтраах.",
    "Түр зогсоох, Алгасах (тоолол эсвэл амралтыг), Дуусгах (дүнгээ харах).",
  ]],
  ["Асуудал гарвал", [
    "Камер нээгдэхгүй бол: " + platform.CAMERA_PERMISSION,
    ...(platform.IOS ? ["Дуу гарахгүй бол iPhone-ы хажуугийн чимээгүй горимын (Silent / Ring) товчийг шалгаад дууг нь " +
      "чангалаарай: чимээгүй горимд вэб аппын дуут дохио гардаггүй."] : []),
    "Тоолол эхлэхгүй бол шалгах жагсаалтын шар «›» мөрийг харна (жишээ нь «Бүтэн бие кадрт багтсан» бол холдоно).",
    "Удаан ажиллаж байвал бусад аппыг хааж, утсаа цэнэглэгчээс салгалгүй ашиглана. Дэлгэцийн баруун дээд буланд хурд (FPS) харагдана.",
    "Камергүйгээр үзэх бол Тохиргоо → Эх үүсвэр → Демо.",
    platform.ANDROID_APP
      ? "Апп интернэтгүй ажиллана: видео утаснаас гардаггүй, хаашаа ч илгээгддэггүй."
      : "Видео утаснаас гардаггүй, хаашаа ч илгээгддэггүй: бүх шинжилгээ утсан дээрээ хийгдэнэ. Анх нээхэд апп (~38 MB) " +
        "татагдаж утсанд хадгалагдана, дараа нь интернэтгүй ажиллана.",
  ]],
];

function helpPage() {
  return `<div class="topbar"><div><h2 class="title">Заавар</h2></div><div class="grow"></div>${themeToggle()}</div>
    ${HELP.map(([title, lines]) => `<div class="card help" style="margin-top:12px"><h3>${title}</h3>
      <ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul></div>`).join("")}
    <div class="card help" style="margin-top:12px"><h3>Нөхцөл ба нууцлал</h3>
      <p>Камерын дүрс утаснаас гардаггүй. Апп ямар мэдээллийг утсанд хадгалдаг, хэрхэн устгахыг эндээс уншина.</p>
      <button class="btn small" style="margin-top:10px" data-act="terms">Үйлчилгээний нөхцөл ба нууцлал
        ${ICONS.next}</button></div>
    <p class="version">Шалгах логик нь компьютерын хувилбартай нэг код · MediaPipe Pose</p>`;
}

// ---- Үйлчилгээний нөхцөл ба нууцлал (текст нь terms.js-д) ---------------------------------------------------------
const termsBody = () => `
  <div class="points">${HIGHLIGHTS.map(([icon, title, text]) => `<div class="point">
    <span class="ico inset">${icon}</span><div><b>${title}</b><p>${text}</p></div></div>`).join("")}</div>
  <div class="legal">
    <span class="label">БҮРЭН ЭХ</span>
    ${SECTIONS.map(([title, lines]) => `<h3>${title}</h3>
      <ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}
    <p class="updated">Сүүлд шинэчилсэн: ${TERMS_UPDATED}</p>
  </div>`;

/** Анх нээхэд (эсвэл нөхцөл өөрчлөгдсөний дараа): зөвшөөрөх хүртэл аппын бусад хуудас нээгдэхгүй. */
function consentPage() {
  return `<div class="topbar"><div class="brand">Ухаалаг дасгалжуулагч</div><div class="grow"></div>${themeToggle()}</div>
    <div class="consent-scroll" data-scroll>
      <div class="label">Эхлэхээс өмнө</div>
      <h2 class="title" style="margin-top:6px">Үйлчилгээний нөхцөл ба нууцлал</h2>
      <p class="sub">Апп камер ашигладаг тул таны мэдээлэлд хэрхэн ханддагийг эхлээд танилцуулъя. Доорх гурав нь гол
        зүйл, бүрэн эх нь түүний доор.</p>
      ${termsBody()}
    </div>
    <div class="consent-footer">
      <button class="check ${agreed ? "on" : ""}" data-act="agree" role="checkbox" aria-checked="${agreed}">
        <span class="box">${ICONS.check}</span>
        <span>Би үйлчилгээний нөхцөл ба нууцлалын бодлогыг уншиж, зөвшөөрч байна</span></button>
      <button class="btn primary big" data-act="accept" ${agreed ? "" : "disabled"}>Зөвшөөрч, үргэлжлүүлэх
        ${ICONS.next}</button>
    </div>`;
}

/** Заавар → «Нөхцөл ба нууцлал»: дахин унших, мэдээллээ устгах. */
function termsPage() {
  const accepted = termsAccepted(TERMS_VERSION);
  const d = accepted ? new Date(accepted.at) : null;
  const two = (n) => String(n).padStart(2, "0");
  const when = d && !Number.isNaN(d.getTime())
    ? `Та ${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}-нд зөвшөөрсөн.` : "";
  return `<div class="topbar"><button class="btn ghost small" data-act="leaveTerms">${ICONS.back} Буцах</button>
      <div class="grow"></div>${themeToggle()}</div>
    <h2 class="title">Үйлчилгээний нөхцөл ба нууцлал</h2>
    ${when ? `<p class="sub">${when}</p>` : ""}
    ${termsBody()}
    <div class="footer">
      <p class="note">Тохиргоо, дасгалын түүх, зөвшөөрлөө энэ утаснаас устгана. Апп анх нээсэн шигээ дахин эхэлнэ.</p>
      <button class="btn" data-act="wipe">${confirmWipe ? "Дахин дарж баталгаажуулна уу" : "Бүх мэдээллээ устгах"}</button>
    </div>`;
}

// ---- Зурах --------------------------------------------------------------------------------------------------------
function renderTabs(name) {
  tabs.classList.toggle("hidden", name === "workout");
  const active = { summary: "start", terms: "help", record: "history" }[name] || name;
  tabs.innerHTML = TABS.map(([key, label, icon]) =>
    `<button class="${key === active ? "on" : ""}" data-tab="${key}">${icon}<span>${label}</span></button>`).join("");
}

function pageHtml(r) {
  if (r.name === "start") return startPage(r.step);
  if (r.name === "settings") return settingsPage();
  if (r.name === "summary") return summaryPage();
  if (r.name === "history") return historyPage();
  if (r.name === "terms") return termsPage();
  if (r.name === "record") return recordPage(findRecord(r.arg));
  return helpPage();
}

/** animate=false: ижил хуудсыг шинэчлэх (сонголт солигдох) үед гүйлгэсэн байрлалыг хадгална. */
function render(animate = true) {
  const r = route();
  if (needConsent()) {   // хаягт аль ч хуудас байсан (жишээ нь #/workout) зөвшөөрөл аваагүй бол нээхгүй
    const old = screen.querySelector("[data-scroll]");
    const scroll = old && !animate ? old.scrollTop : 0;
    tabs.classList.add("hidden");
    syncBars();
    screen.innerHTML = `<div class="page consent" ${animate ? "" : 'style="animation:none"'}>${consentPage()}</div>`;
    if (scroll) screen.querySelector("[data-scroll]").scrollTop = scroll;
    return;
  }
  if (workout && r.name !== "workout") {   // «Буцах» товчоор дасгалаас гарсан
    const result = workout.abandon();
    workout = null;
    if (result) {
      lastResult = result;
      go("#/summary", true);
      return;
    }
  }
  if (r.name === "summary" && !lastResult) {
    go("#/start", true);
    return;
  }
  if (r.name === "record" && !findRecord(r.arg)) {   // устгагдсан эсвэл буруу хаяг
    go("#/history", true);
    return;
  }
  renderTabs(r.name);
  syncBars();
  if (r.name === "workout") {
    if (!workout) {
      screen.innerHTML = "";
      workout = mountWorkout(screen, { onExit: onWorkoutExit });
      window.__workout = workout;
    }
    lastRoute = r;
    return;
  }
  const old = screen.querySelector(".page");
  const scroll = old && !animate ? old.scrollTop : 0;
  let cls = "page";
  if (!animate) cls += " still";
  else if (r.name === "start" && lastRoute.name === "start" && r.step !== lastRoute.step) {
    cls += STEPS.indexOf(r.step) > STEPS.indexOf(lastRoute.step) ? " from-right" : " from-left";
  }
  screen.innerHTML = `<div class="${cls}" ${animate ? "" : 'style="animation:none"'}>${pageHtml(r)}</div>`;
  if (scroll) screen.querySelector(".page").scrollTop = scroll;
  lastRoute = r;
}

function onWorkoutExit({ items, record, to }) {
  workout = null;
  if (to === "workout") {   // камер нээгдээгүй -> демо
    render();
    return;
  }
  if (to === "summary" && items.length) {
    lastResult = { items, record };
    go("#/summary", true);
  } else {
    go("#/start", true);
  }
}

// ---- Үйлдлүүд -----------------------------------------------------------------------------------------------------
const LIMITS = { reps: [1, 50, 1], hold: [10, 300, 5], sets: [1, 10, 1], rest: [15, 180, 15] };

const actions = {
  theme() {
    settings.theme = settings.theme === "dark" ? "light" : "dark";
    saveSettings();
    applyTheme();
    render(false);
  },
  next() {
    const { step } = route();
    if (step === "exercise") {
      go("#/workout");
      return;
    }
    if (step === "level") applyLevel(settings.level);   // сонгосон түвшний зорилгыг хэрэглэнэ
    go("#/start/" + STEPS[STEPS.indexOf(step) + 1]);
  },
  back: () => history.back(),
  level(el) {
    applyLevel(el.dataset.key);
    render(false);
  },
  exercise(el) {
    settings.exercise = el.dataset.key;
    saveSettings();
    render(false);
  },
  set(el) {
    const { name, value } = el.dataset;
    if (name === "level") applyLevel(value);
    else settings[name] = value;
    if (name === "compute") engine.resetVision();
    saveSettings();
    render(false);
  },
  toggle(el) {
    settings[el.dataset.name] = !settings[el.dataset.name];
    saveSettings();
    render(false);
  },
  step(el) {
    const [lo, hi, by] = LIMITS[el.dataset.name];
    settings[el.dataset.name] = Math.min(hi, Math.max(lo, settings[el.dataset.name] + by * +el.dataset.dir));
    saveSettings();
    render(false);
  },
  workout: () => go("#/workout", route().name === "summary"),
  home: () => go("#/start"),
  clear() {
    if (confirmClear) clearHistory();
    confirmClear = !confirmClear;
    render(false);
  },
  agree(el) {   // хуудсыг дахин зурахгүй: гүйлгэсэн байрлал хэвээр үлдэнэ
    agreed = !agreed;
    el.classList.toggle("on", agreed);
    el.setAttribute("aria-checked", String(agreed));
    screen.querySelector('[data-act="accept"]').disabled = !agreed;
  },
  accept() {
    if (!agreed) return;
    acceptTerms(TERMS_VERSION);
    agreed = false;
    render();
  },
  terms: () => go("#/terms"),
  hfilter(el) {
    historyFilter = el.dataset.value;
    render(false);
  },
  record: (el) => go("#/record/" + encodeURIComponent(el.dataset.when)),
  leaveRecord() {   // түүхээс орж ирсэн бол буцна, хаягаар шууд нээсэн бол Түүх рүү
    if (moves > 0) history.back();
    else go("#/history", true);
  },
  leaveTerms() {   // апп дотроос орж ирсэн бол өмнөх хуудас руу, хаягаар шууд нээсэн бол Заавар руу
    if (moves > 0) history.back();
    else go("#/help", true);
  },
  wipe() {
    if (!confirmWipe) {
      confirmWipe = true;
      render(false);
      return;
    }
    wipeAll();
    history.replaceState(null, "", location.pathname + location.search);   // эхлэх хуудас руу
    location.reload();   // тохиргоо анхны утгаараа, зөвшөөрлийн хуудаснаас дахин эхэлнэ
  },
};

screen.addEventListener("click", (e) => {
  audio.unlock();
  if (workout) return;   // дасгалын дэлгэц өөрөө зохицуулна
  const el = e.target.closest("[data-act]");
  if (!el || !actions[el.dataset.act]) return;
  if (el.dataset.act !== "clear") confirmClear = false;
  if (el.dataset.act !== "wipe") confirmWipe = false;
  actions[el.dataset.act](el);
});

tabs.addEventListener("click", (e) => {
  audio.unlock();
  const el = e.target.closest("[data-tab]");
  if (el) go("#/" + el.dataset.tab);
});

window.addEventListener("hashchange", () => {
  confirmClear = false;
  confirmWipe = false;
  moves += 1;
  render();
});

engine.onChange(() => {
  if (route().name === "settings") render(false);   // хувилбарын дугаар ачаалагдсаны дараа гарна
});

applyTheme();
render();
platform.registerServiceWorker(() => route().name === "workout");

// Өөрийгөө шалгах горим (?selftest=1): төлөвөө секунд тутам консолд бичнэ. Android дээр консол logcat-д гардаг тул
// GitHub Actions эмулятор дээр апп үнэхээр ачаалагдаж, давталт тоолж буйг эндээс шалгана.
if (QUERY.get("selftest") === "1") {
  setInterval(() => {
    const v = workout && workout.view;
    console.log("SELFTEST " + JSON.stringify({
      route: route().name, python: engine.state.python, vision: engine.state.vision, delegate: engine.state.delegate,
      stage: engine.state.stage, error: engine.state.error, phase: v ? v.phase : null, reps: v ? v.total_reps : null,
      message: v ? v.message_key : null, state: workout ? workout.state : null,
      perf: document.querySelector(".perf")?.textContent || "", panel: document.querySelector(".w-center")?.innerText || "",
    }));
  }, 1000);
}
// Шалгах логик ба илрүүлэгчийг урьдчилан ачаална: хэрэглэгч түвшин, дасгалаа сонгох хооронд бэлэн болно
setTimeout(() => {
  engine.loadPython().catch(() => {});
  if (settings.source !== "demo") engine.loadVision().catch(() => {});
}, 400);
