import { describe, it, expect } from "vitest";
import { addFeed, addDiaper, startSleep, endSleep, openSleep, formatTime } from "../src/events.js";
import { FEED_PRESETS, FEED_MAX, DIAPER_KINDS } from "../src/presets.js";

const t = (s) => new Date(s.replace(" ", "T")); // "2026-12-07 03:00" -> 本地時間 Date
const TIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

describe("formatTime", () => {
  it("輸出 YYYY-MM-DD HH:mm（補零）", () => {
    expect(formatTime(new Date(2026, 0, 5, 3, 7))).toBe("2026-01-05 03:07");
  });
});

describe("睡眠", () => {
  it("沒有進行中的睡眠時，開始會新增一段 end:null", () => {
    const r = startSleep([], t("2026-12-07 01:00"));
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "sleep", start: "2026-12-07 01:00", end: null, by: "系統" }]);
  });

  it("睡眠尚未結束又按開始：提示先結束上一段，且不新增", () => {
    const events = startSleep([], t("2026-12-07 01:00")).events;
    const r = startSleep(events, t("2026-12-07 02:00"));
    expect(r.ok).toBe(false);
    expect(r.error).toBe("請先結束上一段睡眠");
    expect(events).toHaveLength(1);
  });

  it("結束後可以再開始新的一段", () => {
    let events = startSleep([], t("2026-12-07 01:00")).events;
    const ended = endSleep(events, t("2026-12-07 02:30"));
    expect(ended.ok).toBe(true);
    expect(ended.events[0].end).toBe("2026-12-07 02:30");
    expect(openSleep(ended.events)).toBeNull();
    const again = startSleep(ended.events, t("2026-12-07 03:00"));
    expect(again.ok).toBe(true);
    expect(again.events).toHaveLength(2);
  });

  it("沒有進行中的睡眠時按結束會回傳錯誤", () => {
    const r = endSleep([], t("2026-12-07 02:00"));
    expect(r.ok).toBe(false);
  });

  it("結束時間早於開始時間會回傳錯誤", () => {
    const events = startSleep([], t("2026-12-07 02:00")).events;
    const r = endSleep(events, t("2026-12-07 01:00"));
    expect(r.ok).toBe(false);
    expect(openSleep(events)).not.toBeNull();
  });

  it("開始時間早於上一段的結束時間會被擋下（不產生重疊）", () => {
    const events = [{ type: "sleep", start: "2026-12-07 01:00", end: "2026-12-07 03:00", by: "系統" }];
    const r = startSleep(events, t("2026-12-07 02:00"));
    expect(r.ok).toBe(false);
  });

  it("不修改傳入的陣列", () => {
    const events = [];
    startSleep(events, t("2026-12-07 01:00"));
    expect(events).toEqual([]);
  });
});

describe("餵奶", () => {
  it("快選為 30–210ml 每 30 一格，上限 500", () => {
    expect(FEED_PRESETS).toEqual([30, 60, 90, 120, 150, 180, 210]);
    expect(FEED_MAX).toBe(500);
  });

  it.each([1, 30, 75, 210, 500])("%i ml 可以存", (ml) => {
    const r = addFeed([], ml, t("2026-12-07 03:00"));
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "feed", at: "2026-12-07 03:00", ml, by: "系統" }]);
  });

  it.each([0, -30, 501, NaN, "60", 60.5])("%s 被擋下", (ml) => {
    const r = addFeed([], ml, t("2026-12-07 03:00"));
    expect(r.ok).toBe(false);
  });
});

describe("尿布", () => {
  it("選項固定為 濕 / 便 / 濕+便", () => {
    expect(DIAPER_KINDS).toEqual(["濕", "便", "濕+便"]);
  });

  it.each(["濕", "便", "濕+便"])("%s 可以存", (kind) => {
    const r = addDiaper([], kind, t("2026-12-07 03:00"));
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "diaper", at: "2026-12-07 03:00", kind, by: "系統" }]);
  });

  it.each(["乾", "", undefined])("%s 被擋下", (kind) => {
    expect(addDiaper([], kind, t("2026-12-07 03:00")).ok).toBe(false);
  });
});

describe("格式與題目包相容", () => {
  it("新事件的欄位與時間格式與 data/*.json 一致", () => {
    let events = addFeed([], 90, t("2026-12-07 03:00")).events;
    events = addDiaper(events, "濕+便", t("2026-12-07 03:10")).events;
    events = startSleep(events, t("2026-12-07 03:20")).events;
    events = endSleep(events, t("2026-12-07 05:00")).events;
    const keys = events.map((e) => Object.keys(e).sort().join(","));
    expect(keys).toEqual(["at,by,ml,type", "at,by,kind,type", "by,end,start,type"]);
    for (const e of events) {
      for (const k of ["at", "start", "end"]) if (k in e) expect(e[k]).toMatch(TIME_RE);
    }
  });
});
