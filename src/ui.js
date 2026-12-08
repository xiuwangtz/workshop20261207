import { FEED_PRESETS, DIAPER_KINDS, RECORDERS } from "./presets.js";
import { addFeed, addDiaper, startSleep, endSleep, openSleep, lastFeedMl, formatTime } from "./events.js";
import { load, save } from "./store.js";
import { getRecorder, setRecorder } from "./recorder.js";
import { dailySummary, recorderCounts, toCSV, toRowCells, reportDates } from "./report.js";
import { importEvents, parseImportFile } from "./importer.js";

const $ = (id) => document.getElementById(id);
let events = await load();
let recorder = getRecorder(localStorage);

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

function render() {
  // 新的在上；同一分鐘內也是後記的在上（先反轉，穩定排序會保留這個順序）
  const recent = [...events].reverse().sort((a, b) => (b.at ?? b.start).localeCompare(a.at ?? a.start)).slice(0, 50);
  $("list").replaceChildren(...recent.map((e) => {
    const li = el("li");
    li.append(el("time", e.at ?? e.start), el("span", describe(e)), el("span", e.by, "by"));
    return li;
  }));
  const open = openSleep(events);
  $("status").textContent = open ? `睡眠中（${open.start.slice(11)} 開始）` : "";
  for (const b of $("recorder").children) b.setAttribute("aria-pressed", String(b.dataset.name === recorder));
}

// 只在啟動與成功記一筆餵奶後帶入，避免切換記錄者等重繪時蓋掉使用者正在輸入的數字
function prefillMl() {
  $("ml").value = lastFeedMl(events) ?? "";
}

function showMsg(text, isError) {
  $("msg").className = isError ? "err" : "";
  $("msg").textContent = text;
}

function apply(result, okText) {
  if (!result.ok) {
    showMsg(result.error, true);
    return false;
  }
  events = result.events;
  save(events);
  render();
  showMsg(`✓ ${okText}（${recorder}）`);
  return true;
}

function addFeedNow(ml) {
  if (apply(addFeed(events, ml, new Date(), recorder), `餵奶 ${ml} ml`)) prefillMl();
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
$("feed").prepend(...FEED_PRESETS.map((ml) => button(String(ml), () => addFeedNow(ml))));
$("manual").addEventListener("submit", (ev) => {
  ev.preventDefault();
  addFeedNow(Number($("ml").value));
});
$("diaper").append(...DIAPER_KINDS.map((k) => button(k, () => apply(addDiaper(events, k, new Date(), recorder), `尿布 ${k}`))));
$("sleep-start").addEventListener("click", () => apply(startSleep(events, new Date(), recorder), "開始睡眠"));
$("sleep-end").addEventListener("click", () => apply(endSleep(events, new Date()), "結束睡眠"));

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

render();
prefillMl();
