import { DEFAULT_BY } from "./presets.js";
import { isValidMl, formatTime } from "./events.js";

const TIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
// 格式正確且日期時間真的存在（排除 02-30、25:00 這類值）
function isTime(s) {
  if (typeof s !== "string" || !TIME_RE.test(s)) return false;
  const [y, mo, d, h, mi] = s.split(/[- :]/).map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && t.getUTCHours() === h && t.getUTCMinutes() === mi;
}

export function parseImportFile(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "檔案不是有效的 JSON，未匯入任何紀錄" };
  }
  if (!Array.isArray(json?.events)) return { ok: false, error: "檔案裡找不到 events 紀錄，未匯入任何紀錄" };
  return { ok: true, events: json.events };
}

// 檢查單筆格式，回傳整理後的紀錄或錯誤類型
// 順序：格式錯誤 → 未來時間 → 奶量異常 → 結束早於開始（重複、睡眠重疊在 importEvents 判斷）
function check(e, nowStr) {
  const by = e?.by ?? DEFAULT_BY;
  if (e?.type === "feed") {
    if (!isTime(e.at) || typeof e.ml !== "number") return { reason: "格式錯誤" };
    if (e.at > nowStr) return { reason: "未來時間" };
    if (!isValidMl(e.ml)) return { reason: "奶量異常" };
    return { event: { type: "feed", at: e.at, ml: e.ml, by } };
  }
  if (e?.type === "diaper") {
    if (!isTime(e.at) || !["濕", "便", "濕+便"].includes(e.kind)) return { reason: "格式錯誤" };
    if (e.at > nowStr) return { reason: "未來時間" };
    return { event: { type: "diaper", at: e.at, kind: e.kind === "濕+便" ? "便" : e.kind, by } };
  }
  if (e?.type === "sleep") {
    if (!isTime(e.start) || !isTime(e.end)) return { reason: "格式錯誤" };
    if (e.start > nowStr || e.end > nowStr) return { reason: "未來時間" };
    if (e.end < e.start) return { reason: "結束早於開始" };
    return { event: { type: "sleep", start: e.start, end: e.end, by } };
  }
  return { reason: "格式錯誤" };
}

const timeOf = (e) => e.at ?? e.start;
const keyOf = (e) => `${e.type}|${timeOf(e)}`;
// 首尾相接不算重疊；手機上未結束的睡眠視為持續到現在之後
const overlaps = (a, b) => a.start < (b.end ?? "9999") && b.start < (a.end ?? "9999");

// 匯入：不修改 existing；有問題的筆不匯入，其餘照常匯入
// 晚於現在的紀錄不匯入，否則之後的「開始睡眠」會一直被判為重疊
export function importEvents(existing, incoming, now = new Date()) {
  const nowStr = formatTime(now);
  const keys = new Set(existing.map(keyOf));
  const sleeps = existing.filter((e) => e.type === "sleep");
  const accepted = [];
  const rejected = [];

  const reject = (index, reason) => {
    const raw = incoming[index];
    rejected.push({ index, time: String(raw?.at ?? raw?.start ?? "（無時間）"), reason });
  };

  const valid = [];
  incoming.forEach((raw, index) => {
    const { event, reason } = check(raw, nowStr);
    if (reason) reject(index, reason);
    else valid.push({ index, event });
  });

  // 依發生時間處理，檔內睡眠重疊時保留較早開始者
  valid.sort((a, b) => timeOf(a.event).localeCompare(timeOf(b.event)) || a.index - b.index);

  for (const { index, event } of valid) {
    if (keys.has(keyOf(event))) { reject(index, "重複"); continue; }
    if (event.type === "sleep" && sleeps.some((s) => overlaps(s, event))) { reject(index, "睡眠重疊"); continue; }
    keys.add(keyOf(event));
    if (event.type === "sleep") sleeps.push(event);
    accepted.push({ index, event });
  }

  accepted.sort((a, b) => a.index - b.index);
  rejected.sort((a, b) => a.index - b.index);
  return {
    events: [...existing, ...accepted.map((a) => a.event)],
    rejected: rejected.map(({ time, reason }) => ({ time, reason })),
  };
}
