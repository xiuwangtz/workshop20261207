import { describe, it, expect } from "vitest";
import { addFeed, addDiaper, startSleep, endSleep, openSleep, lastFeedMl, formatTime, deleteEvent } from "../src/events.js";
import { FEED_PRESETS, FEED_MIN, FEED_MAX, DIAPER_KINDS } from "../src/presets.js";

const t = (s) => new Date(s.replace(" ", "T")); // "2026-12-07 03:00" -> 本地時間 Date
const TIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

describe("formatTime", () => {
  it("輸出 YYYY-MM-DD HH:mm（補零）", () => {
    expect(formatTime(new Date(2026, 0, 5, 3, 7))).toBe("2026-01-05 03:07");
  });
});

describe("睡眠（1-01～1-05）", () => {
  it("1-02 沒有進行中的睡眠時，開始會新增一段 end:null", () => {
    const r = startSleep([], t("2026-12-07 01:00"), "媽媽");
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "sleep", start: "2026-12-07 01:00", end: null, by: "媽媽" }]);
  });

  it("1-01 睡眠尚未結束又按開始：提示先結束上一段，且不新增", () => {
    const events = startSleep([], t("2026-12-07 01:00"), "媽媽").events;
    const r = startSleep(events, t("2026-12-07 02:00"), "媽媽");
    expect(r.ok).toBe(false);
    expect(r.error).toBe("請先結束上一段睡眠");
    expect(events).toHaveLength(1);
  });

  it("1-02 結束後可以再開始新的一段", () => {
    const events = startSleep([], t("2026-12-07 01:00"), "媽媽").events;
    const ended = endSleep(events, t("2026-12-07 02:30"));
    expect(ended.ok).toBe(true);
    expect(ended.events[0].end).toBe("2026-12-07 02:30");
    expect(openSleep(ended.events)).toBeNull();
    const again = startSleep(ended.events, t("2026-12-07 03:00"), "媽媽");
    expect(again.ok).toBe(true);
    expect(again.events).toHaveLength(2);
  });

  it("1-04 沒有進行中的睡眠時按結束會回傳錯誤", () => {
    expect(endSleep([], t("2026-12-07 02:00")).ok).toBe(false);
  });

  it("1-05 結束時間早於開始時間會回傳錯誤", () => {
    const events = startSleep([], t("2026-12-07 02:00"), "媽媽").events;
    expect(endSleep(events, t("2026-12-07 01:00")).ok).toBe(false);
    expect(openSleep(events)).not.toBeNull();
  });

  it("1-03 開始時間早於上一段的結束時間會被擋下", () => {
    const events = [{ type: "sleep", start: "2026-12-07 01:00", end: "2026-12-07 03:00", by: "系統" }];
    expect(startSleep(events, t("2026-12-07 02:00"), "媽媽").ok).toBe(false);
  });

  it("不修改傳入的陣列", () => {
    const events = [];
    startSleep(events, t("2026-12-07 01:00"), "媽媽");
    expect(events).toEqual([]);
  });
});

describe("餵奶（1-10～1-12）", () => {
  it("1-10 範圍為 10–300，快選值都落在範圍內", () => {
    expect(FEED_MIN).toBe(10);
    expect(FEED_MAX).toBe(300);
    expect(FEED_PRESETS.length).toBeGreaterThan(0);
    for (const ml of FEED_PRESETS) {
      expect(Number.isInteger(ml)).toBe(true);
      expect(ml).toBeGreaterThanOrEqual(FEED_MIN);
      expect(ml).toBeLessThanOrEqual(FEED_MAX);
    }
  });

  it.each([10, 30, 75, 210, 300])("1-11 %i ml 可以存", (ml) => {
    const r = addFeed([], ml, t("2026-12-07 03:00"), "媽媽");
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "feed", at: "2026-12-07 03:00", ml, by: "媽媽" }]);
  });

  it.each([9, 301, 500, 0, -30])("1-11 %i ml 超出範圍被擋下", (ml) => {
    expect(addFeed([], ml, t("2026-12-07 03:00"), "媽媽").ok).toBe(false);
  });

  it.each([60.5, NaN, "60", "", undefined])("1-12 %s 不是整數被擋下", (ml) => {
    expect(addFeed([], ml, t("2026-12-07 03:00"), "媽媽").ok).toBe(false);
  });
});

describe("手動輸入預設帶上次量（1-13～1-16）", () => {
  const base = [
    { type: "feed", at: "2026-12-06 20:00", ml: 80, by: "系統" },
    { type: "feed", at: "2026-12-06 23:30", ml: 100, by: "系統" },
    { type: "diaper", at: "2026-12-07 00:10", kind: "濕", by: "系統" },
  ];

  it("沒有任何餵奶紀錄時回傳 null", () => {
    expect(lastFeedMl([])).toBeNull();
  });

  it("1-13 取時間最晚一筆餵奶的量", () => {
    expect(lastFeedMl(base)).toBe(100);
  });

  it("1-14 新記一筆 90 後變成 90", () => {
    const events = addFeed(base, 90, t("2026-12-07 03:00"), "媽媽").events;
    expect(lastFeedMl(events)).toBe(90);
  });

  it("1-15 補記一筆時間較早的紀錄，預設值不變", () => {
    const events = addFeed(base, 60, t("2026-12-06 21:00"), "媽媽").events;
    expect(lastFeedMl(events)).toBe(100);
  });

  it("1-16 不分記錄者", () => {
    const events = addFeed(base, 90, t("2026-12-07 03:00"), "爸爸").events;
    expect(lastFeedMl(events)).toBe(90);
  });
});

describe("尿布（1-20～1-21）", () => {
  it("1-20 選項只有 濕 / 便", () => {
    expect(DIAPER_KINDS).toEqual(["濕", "便"]);
  });

  it.each(["濕", "便"])("%s 可以存", (kind) => {
    const r = addDiaper([], kind, t("2026-12-07 03:00"), "爸爸");
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([{ type: "diaper", at: "2026-12-07 03:00", kind, by: "爸爸" }]);
  });

  it.each(["濕+便", "乾", "", undefined])("1-21 %s 被擋下", (kind) => {
    expect(addDiaper([], kind, t("2026-12-07 03:00"), "爸爸").ok).toBe(false);
  });
});

describe("格式與題目包相容", () => {
  it("新事件的欄位與時間格式與 data/*.json 一致", () => {
    let events = addFeed([], 90, t("2026-12-07 03:00"), "媽媽").events;
    events = addDiaper(events, "便", t("2026-12-07 03:10"), "媽媽").events;
    events = startSleep(events, t("2026-12-07 03:20"), "媽媽").events;
    events = endSleep(events, t("2026-12-07 05:00")).events;
    const keys = events.map((e) => Object.keys(e).sort().join(","));
    expect(keys).toEqual(["at,by,ml,type", "at,by,kind,type", "by,end,start,type"]);
    for (const e of events) {
      for (const k of ["at", "start", "end"]) if (k in e) expect(e[k]).toMatch(TIME_RE);
    }
  });
});

describe("列表刪除（US-1：誤點可刪除該筆）", () => {
  const feed = (ml, at) => ({ type: "feed", at, ml, by: "媽媽" });

  it("只刪掉指定的那一筆，其他紀錄與順序不變", () => {
    const a = feed(60, "2026-12-07 01:00"), b = feed(90, "2026-12-07 02:00"), c = { type: "diaper", at: "2026-12-07 02:05", kind: "濕", by: "爸爸" };
    const r = deleteEvent([a, b, c], b);
    expect(r.ok).toBe(true);
    expect(r.events).toEqual([a, c]);
  });

  it("連點產生兩筆一模一樣的紀錄，刪一筆只會少一筆", () => {
    const x = feed(90, "2026-12-07 02:00"), y = feed(90, "2026-12-07 02:00");
    const r = deleteEvent([x, y], y);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toBe(x);
  });

  it("不修改原本的陣列", () => {
    const events = [feed(60, "2026-12-07 01:00")];
    deleteEvent(events, events[0]);
    expect(events).toHaveLength(1);
  });

  it("刪掉最晚那筆餵奶後，預設奶量改帶下一筆（C1-7）", () => {
    const a = feed(60, "2026-12-07 01:00"), b = feed(150, "2026-12-07 02:00");
    expect(lastFeedMl(deleteEvent([a, b], b).events)).toBe(60);
  });

  it("刪掉進行中的睡眠後，可以重新開始睡眠", () => {
    const events = startSleep([], t("2026-12-07 03:00"), "媽媽").events;
    const after = deleteEvent(events, openSleep(events)).events;
    expect(openSleep(after)).toBeNull();
    expect(startSleep(after, t("2026-12-07 03:05"), "媽媽").ok).toBe(true);
  });

  it("找不到這筆（例如已被刪除）時回傳錯誤", () => {
    const r = deleteEvent([feed(60, "2026-12-07 01:00")], feed(60, "2026-12-07 01:00"));
    expect(r.ok).toBe(false);
  });
});
