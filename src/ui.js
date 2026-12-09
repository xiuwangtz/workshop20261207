import { FEED_PRESETS, DIAPER_KINDS, RECORDERS } from "./presets.js";
import { addFeed, addDiaper, startSleep, endSleep, openSleep, lastFeedMl, formatTime, deleteEvent } from "./events.js";
import { load, save } from "./store.js";
import { getRecorder, setRecorder } from "./recorder.js";
import { dailySummary, recorderCounts, toCSV, toRowCells, reportDates } from "./report.js";
import { importEvents, parseImportFile } from "./importer.js";

const $ = (id) => document.getElementById(id);
let events = await load();
let recorder = getRecorder(localStorage);
let picked = null; // 列表中被點選、正顯示「刪除」的那一筆

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function describe(e) {
  if (e.type === "feed") return `餵奶 ${e.ml} ml`;
  if (e.type === "diaper") return `尿布 ${e.kind}`;
  return e.end ? `睡眠 至 ${e.end.slice(11)}` : "睡眠中…";
}

// 白天 07:00～19:00 用糖果色，其餘時間用柔和的夜間色
function applyTheme() {
  const h = new Date().getHours();
  document.documentElement.dataset.theme = h >= 7 && h < 19 ? "day" : "night";
}

const typeClass = (e) => `t-${e.type === "diaper" ? e.kind : e.type}`;
const typeColor = (e) => (e.type === "diaper" ? (e.kind === "濕" ? "wet" : "poop") : e.type);

function render(highlight) {
  // 新的在上；同一分鐘內也是後記的在上（先反轉，穩定排序會保留這個順序）
  const recent = [...events].reverse().sort((a, b) => (b.at ?? b.start).localeCompare(a.at ?? a.start)).slice(0, 50);
  $("list").replaceChildren(...recent.map((e) => {
    const li = el("li", null, typeClass(e) + (e === highlight ? " new" : "") + (e === picked ? " picked" : ""));
    // 選取時時間省略年份，把空間留給說明，看清楚要刪的是哪一筆
    li.append(el("time", (e.at ?? e.start).slice(e === picked ? 5 : 0)), el("span", describe(e)), el("span", e.by, "by"));
    // 點一下紀錄才出現「刪除」，避免滑動列表時誤刪；再點一次收起
    li.addEventListener("click", () => {
      picked = picked === e ? null : e;
      render();
    });
    if (e === picked) {
      const del = button("刪除", (ev) => {
        ev.stopPropagation();
        del.disabled = true;
        li.classList.add("leaving");
        setTimeout(() => removeEvent(e, del), 220);
      });
      del.className = "del";
      li.append(del);
    }
    return li;
  }));
  const open = openSleep(events);
  $("status").textContent = open ? `🌙 睡眠中（${open.start.slice(11)} 開始）` : "";
  $("status").className = open ? "sleeping" : "";
  for (const b of $("recorder").children) b.setAttribute("aria-pressed", String(b.dataset.name === recorder));
}

// 只在啟動與成功記一筆餵奶後帶入，避免切換記錄者等重繪時蓋掉使用者正在輸入的數字
function prefillMl() {
  $("ml").value = lastFeedMl(events) ?? "";
}

// ── 回饋：訊息卡、5 秒復原、飄出圖示、震動 ──
let undoTimer;
let undoEvents = null;
let undoLabel = "";

// 任何新訊息都會讓上一個復原失效，只有剛記下的那一筆能復原
function showMsg(text, isError, canUndo = false) {
  clearTimeout(undoTimer);
  if (!canUndo) undoEvents = null;
  $("toast").className = text ? (isError ? "show err" : "show") : "";
  $("msg").textContent = text;
  $("undo").hidden = !canUndo;
  $("bar").classList.remove("run");
  if (canUndo) {
    void $("bar").offsetWidth; // 重新播放倒數條
    $("bar").classList.add("run");
    undoTimer = setTimeout(() => showMsg(""), 5000);
  }
}

$("undo").addEventListener("click", () => {
  if (!undoEvents) return;
  events = undoEvents;
  save(events);
  render();
  prefillMl();
  showMsg(`↩ 已復原「${undoLabel}」，就像沒按過`);
});

function pop(r, text, color) {
  if (!r || !text) return;
  const p = el("div", text, "pop");
  p.style.left = `${r.left + r.width / 2}px`;
  p.style.top = `${r.top + r.height / 2}px`;
  p.style.setProperty("--c", `var(--${color})`);
  document.body.append(p);
  setTimeout(() => p.remove(), 1000);
}

function shake(node) {
  if (!node) return;
  node.classList.remove("shake");
  void node.offsetWidth;
  node.classList.add("shake");
  setTimeout(() => node.classList.remove("shake"), 400);
}

// fx：{ btn 按下的按鈕, icon 飄出的文字, color 類別色 }
function apply(result, okText, fx = {}) {
  if (!result.ok) {
    shake(fx.btn);
    navigator.vibrate?.([30, 40, 30]);
    showMsg(result.error, true);
    return false;
  }
  const before = events;
  const rect = fx.btn?.getBoundingClientRect(); // 重繪前先記位置，刪除按鈕重繪後就不在了
  events = result.events;
  save(events);
  picked = null;
  render(events.find((e) => !before.includes(e)));
  pop(rect, fx.icon, fx.color);
  navigator.vibrate?.(15);
  undoEvents = before;
  undoLabel = okText;
  showMsg(fx.msg ?? `✓ 已記下 ${okText}（${recorder}）`, false, true);
  return true;
}

// US-1：誤點的紀錄在列表刪除；刪錯了 5 秒內可復原
function removeEvent(e, btn) {
  const label = `${describe(e)}（${(e.at ?? e.start).slice(5)}）`;
  if (apply(deleteEvent(events, e), label, { btn, icon: "🗑 已刪除", color: typeColor(e), msg: `🗑 已刪除 ${label}` })) prefillMl();
  else render();
}

function addFeedNow(ml, btn) {
  if (apply(addFeed(events, ml, new Date(), recorder), `餵奶 ${ml} ml`, { btn, icon: `🍼 +${ml}ml`, color: "feed" })) prefillMl();
}

function button(text, onClick) {
  const b = el("button", text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

function download(filename, text, type) {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ── 記錄 ──
$("recorder").append(...RECORDERS.map((name) => {
  const b = button(name, () => {
    setRecorder(localStorage, name);
    recorder = name;
    render();
    showMsg(`目前記錄者：${name}`);
  });
  b.dataset.name = name;
  return b;
}));
// 快選奶量：量越大底色越深一點，一眼看出份量（只是視覺，不做判斷）
$("feed").prepend(...FEED_PRESETS.map((ml, i) => {
  const b = button(`🍼 ${ml}`, (ev) => addFeedNow(ml, ev.currentTarget));
  b.className = "feed";
  b.style.setProperty("--k", (0.55 + 0.6 * i / (FEED_PRESETS.length - 1)).toFixed(2));
  return b;
}));
$("manual").addEventListener("submit", (ev) => {
  ev.preventDefault();
  addFeedNow(Number($("ml").value), ev.submitter ?? $("manual").querySelector("button"));
});
const DIAPER_FX = { 濕: { icon: "💧 濕", label: "💧 濕" }, 便: { icon: "⭐ 便", label: "⭐ 便" } };
$("diaper").append(...DIAPER_KINDS.map((k) => {
  const fx = DIAPER_FX[k] ?? { icon: k, label: k };
  const b = button(fx.label, (ev) => apply(addDiaper(events, k, new Date(), recorder), `尿布 ${k}`,
    { btn: ev.currentTarget, icon: fx.icon, color: k === "濕" ? "wet" : "poop" }));
  b.className = k;
  return b;
}));
$("sleep-start").addEventListener("click", (ev) => apply(startSleep(events, new Date(), recorder), "開始睡眠", { btn: ev.currentTarget, icon: "🌙 晚安", color: "sleep" }));
$("sleep-end").addEventListener("click", (ev) => apply(endSleep(events, new Date()), "結束睡眠", { btn: ev.currentTarget, icon: "☀️ 醒來了", color: "sleep" }));

// ── 全螢幕頁（報告、匯入結果） ──
function openSheet(title, body, actions) {
  $("sheet-title").textContent = title;
  $("sheet-body").replaceChildren(...body);
  $("sheet-actions").replaceChildren(...actions, button("關閉", () => ($("sheet").hidden = true)));
  $("sheet").hidden = false;
}

function table(header, rows) {
  const t = el("table");
  const head = el("tr");
  head.append(...header.map((h) => el("th", h)));
  t.append(head, ...rows.map((cells) => {
    const tr = el("tr");
    tr.append(...cells.map((c) => el("td", String(c))));
    return tr;
  }));
  return t;
}

// ── 回診報告 ──
// 與 CSV 標題相同，只是折行，讓 7 欄在手機寬度內放得下
const SCREEN_HEADER = ["日期", "餵奶\n次數", "餵奶\n總量(ml)", "尿布數", "濕", "便", "睡眠\n時數"];
function renderReport(startDate) {
  const rows = dailySummary(events, startDate);
  const counts = recorderCounts(events, startDate);
  const dates = reportDates(startDate);
  $("sheet-body").replaceChildren(
    el("p", `${dates[0]} ～ ${dates.at(-1)}（7 天）`, "muted"),
    table(SCREEN_HEADER, rows.map(toRowCells)),
    el("h3", "記錄者統計（此 7 天，筆數）"),
    Object.keys(counts).length
      ? table(["記錄者", "筆數"], Object.entries(counts))
      : el("p", "此期間沒有紀錄", "muted"),
    el("p", "睡眠跨午夜拆開計入兩天；尚未結束的睡眠不計入。", "muted"),
  );
}

$("open-report").addEventListener("click", () => {
  const latest = events.map((e) => e.at ?? e.start).sort().at(-1) ?? formatTime(new Date());
  const d = new Date(latest.slice(0, 10) + "T00:00");
  d.setDate(d.getDate() - 6);
  const input = el("input");
  input.type = "date";
  input.value = formatTime(d).slice(0, 10);
  input.setAttribute("aria-label", "起始日");
  input.addEventListener("change", () => input.value && renderReport(input.value));
  const csv = button("下載 CSV", () => {
    download(`回診報告_${input.value}.csv`, toCSV(dailySummary(events, input.value)), "text/csv;charset=utf-8");
  });
  openSheet("回診報告", [], [input, csv]);
  renderReport(input.value);
});

// ── 匯入／匯出 ──
$("open-import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  $("file").value = "";
  if (!file) return;
  const parsed = parseImportFile(await file.text());
  if (!parsed.ok) return openSheet("匯入失敗", [el("p", parsed.error)], []);
  const { events: merged, rejected } = importEvents(events, parsed.events);
  const added = merged.length - events.length;
  events = merged;
  save(events);
  render();
  showMsg(`✓ 匯入 ${added} 筆，未匯入 ${rejected.length} 筆`);
  openSheet("匯入結果", [
    el("p", `已匯入 ${added} 筆；未匯入 ${rejected.length} 筆。手機上原本的紀錄沒有被修改。`),
    ...(rejected.length ? [table(["發生時間", "未匯入原因"], rejected.map((r) => [r.time, r.reason]))] : []),
  ], []);
});

$("export").addEventListener("click", () => {
  const stamp = formatTime(new Date()).replace(/[-: ]/g, "");
  download(`寶寶紀錄_${stamp}.json`, JSON.stringify({ note: "寶寶紀錄備份；by＝記錄者", events }, null, 1), "application/json");
  showMsg("✓ 已匯出 JSON 備份");
});

applyTheme();
setInterval(applyTheme, 60_000);
render();
prefillMl();
