// 回診報告：只統計數字，不做任何醫療判斷
export const REPORT_DAYS = 7;

// "YYYY-MM-DD HH:mm" → 分鐘數（以 UTC 計算，避開時區與日光節約）
const toMin = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)) / 60000;

function addDays(date, n) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}

export function reportDates(startDate) {
  return Array.from({ length: REPORT_DAYS }, (_, i) => addDays(startDate, i));
}

export function dailySummary(events, startDate) {
  return reportDates(startDate).map((date) => {
    const row = { date, feedCount: 0, feedMl: 0, diaperCount: 0, wet: 0, poop: 0, sleepMinutes: 0 };
    const dayStart = toMin(date + " 00:00");
    const dayEnd = dayStart + 24 * 60;
    for (const e of events) {
      if (e.type === "feed" && e.at.startsWith(date)) {
        row.feedCount++;
        row.feedMl += e.ml;
      } else if (e.type === "diaper" && e.at.startsWith(date)) {
        row.diaperCount++;
        if (e.kind === "濕") row.wet++;
        else row.poop++;
      } else if (e.type === "sleep" && e.end) {
        // 跨午夜拆開：只算落在這一天內的分鐘數
        const overlap = Math.min(toMin(e.end), dayEnd) - Math.max(toMin(e.start), dayStart);
        if (overlap > 0) row.sleepMinutes += overlap;
      }
    }
    return row;
  });
}

// 記錄者統計：只算選定的 7 天，以發生（開始）時間判斷日期；未結束的睡眠不算
export function recorderCounts(events, startDate) {
  const dates = new Set(reportDates(startDate));
  const counts = {};
  for (const e of events) {
    if (e.type === "sleep" && !e.end) continue;
    if (!dates.has((e.at ?? e.start).slice(0, 10))) continue;
    counts[e.by] = (counts[e.by] ?? 0) + 1;
  }
  return counts;
}

export const sleepHours = (minutes) => (minutes / 60).toFixed(2);

export const CSV_HEADER = ["日期", "餵奶次數", "餵奶總量(ml)", "尿布數", "濕", "便", "睡眠時數"];

export function toRowCells(r) {
  return [r.date, r.feedCount, r.feedMl, r.diaperCount, r.wet, r.poop, sleepHours(r.sleepMinutes)];
}

// 開頭加 BOM，Excel 開啟中文不亂碼
export function toCSV(rows) {
  return "﻿" + [CSV_HEADER, ...rows.map(toRowCells)].map((cells) => cells.join(",")).join("\r\n") + "\r\n";
}
