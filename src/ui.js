import { FEED_PRESETS, DIAPER_KINDS } from "./presets.js";
import { addFeed, addDiaper, startSleep, endSleep, openSleep } from "./events.js";
import { load, save } from "./store.js";

const $ = (id) => document.getElementById(id);
let events = await load();

function describe(e) {
  if (e.type === "feed") return `餵奶 ${e.ml} ml`;
  if (e.type === "diaper") return `尿布 ${e.kind}`;
  return e.end ? `睡眠 至 ${e.end.slice(11)}` : "睡眠中…";
}

function render() {
  const recent = [...events].sort((a, b) => (b.at ?? b.start).localeCompare(a.at ?? a.start)).slice(0, 50);
  $("list").replaceChildren(...recent.map((e) => {
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.textContent = e.at ?? e.start;
    li.append(time, describe(e));
    return li;
  }));
  const open = openSleep(events);
  $("status").textContent = open ? `睡眠中（${open.start.slice(11)} 開始）` : "";
}

function apply(result, okText) {
  const msg = $("msg");
  if (result.ok) {
    events = result.events;
    save(events);
    render();
    msg.className = "";
    msg.textContent = "✓ " + okText;
  } else {
    msg.className = "err";
    msg.textContent = result.error;
  }
}

function button(text, onClick) {
  const b = document.createElement("button");
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

$("feed").prepend(...FEED_PRESETS.map((ml) => button(String(ml), () => apply(addFeed(events, ml, new Date()), `餵奶 ${ml} ml`))));
$("manual").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const ml = Number($("ml").value);
  apply(addFeed(events, ml, new Date()), `餵奶 ${ml} ml`);
  $("ml").value = "";
});
$("diaper").append(...DIAPER_KINDS.map((k) => button(k, () => apply(addDiaper(events, k, new Date()), `尿布 ${k}`))));
$("sleep-start").addEventListener("click", () => apply(startSleep(events, new Date()), "開始睡眠"));
$("sleep-end").addEventListener("click", () => apply(endSleep(events, new Date()), "結束睡眠"));

render();
