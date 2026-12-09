import { FEED_MIN, FEED_MAX, DIAPER_KINDS, DEFAULT_BY } from "./presets.js";

// 事件格式沿用 data/*.json；時間字串 "YYYY-MM-DD HH:mm" 可直接用字串比較先後
const pad = (n) => String(n).padStart(2, "0");

export function formatTime(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const ok = (events) => ({ ok: true, events });
const fail = (error) => ({ ok: false, error });

export function isValidMl(ml) {
  return Number.isInteger(ml) && ml >= FEED_MIN && ml <= FEED_MAX;
}

export function addFeed(events, ml, now, by = DEFAULT_BY) {
  if (!isValidMl(ml)) return fail(`奶量需為 ${FEED_MIN}–${FEED_MAX} 的整數 ml`);
  return ok([...events, { type: "feed", at: formatTime(now), ml, by }]);
}

// 時間最晚那一筆餵奶的量（不看新增順序、不分記錄者）
export function lastFeedMl(events) {
  let last = null;
  for (const e of events) if (e.type === "feed" && (!last || e.at >= last.at)) last = e;
  return last ? last.ml : null;
}

export function addDiaper(events, kind, now, by = DEFAULT_BY) {
  if (!DIAPER_KINDS.includes(kind)) return fail("尿布選項只有：" + DIAPER_KINDS.join("、"));
  return ok([...events, { type: "diaper", at: formatTime(now), kind, by }]);
}

export function openSleep(events) {
  return events.find((e) => e.type === "sleep" && e.end == null) ?? null;
}

export function startSleep(events, now, by = DEFAULT_BY) {
  if (openSleep(events)) return fail("請先結束上一段睡眠");
  const start = formatTime(now);
  const overlaps = events.some((e) => e.type === "sleep" && start < e.end);
  if (overlaps) return fail("開始時間早於上一段睡眠的結束時間");
  return ok([...events, { type: "sleep", start, end: null, by }]);
}

export function endSleep(events, now) {
  const open = openSleep(events);
  if (!open) return fail("目前沒有進行中的睡眠");
  const end = formatTime(now);
  if (end < open.start) return fail("結束時間不能早於開始時間");
  return ok(events.map((e) => (e === open ? { ...e, end } : e)));
}

// 依物件本身比對，連點產生兩筆一模一樣的紀錄時只會刪掉被點的那一筆
export function deleteEvent(events, target) {
  if (!events.includes(target)) return fail("找不到這筆紀錄，可能已經刪除了");
  return ok(events.filter((e) => e !== target));
}
