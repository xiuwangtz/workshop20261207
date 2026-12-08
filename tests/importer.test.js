import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { importEvents, parseImportFile } from "../src/importer.js";
import { normalizeSeed } from "../src/store.js";
import { recorderCounts } from "../src/report.js";
import { startSleep } from "../src/events.js";

const read = (f) => readFileSync(new URL(`../data/${f}`, import.meta.url), "utf-8");
const seed = normalizeSeed(JSON.parse(read("baby_seed.json")));
const history = JSON.parse(read("baby_history.json")).events;

describe("US-5 把 history 匯入已有 seed 的手機", () => {
  const result = importEvents(seed, history);
  const reasonAt = (time) => result.rejected.filter((r) => r.time === time).map((r) => r.reason);

  it("5-01 H1 重複的餵奶：第二筆拒絕（重複）", () => {
    expect(reasonAt("2026-11-16 22:33")).toEqual(["重複"]);
    expect(result.events.filter((e) => e.type === "feed" && e.at === "2026-11-16 22:33")).toHaveLength(1);
  });

  it("5-02 H2 檔內睡眠重疊：保留 01:02，拒絕 01:32（睡眠重疊）", () => {
    expect(reasonAt("2026-11-20 01:32")).toEqual(["睡眠重疊"]);
    expect(result.events.some((e) => e.type === "sleep" && e.start === "2026-11-20 01:02")).toBe(true);
    expect(result.events.some((e) => e.type === "sleep" && e.start === "2026-11-20 01:32")).toBe(false);
  });

  it("5-03 H3 結束早於開始：只列一個原因", () => {
    expect(reasonAt("2026-11-24 14:30")).toEqual(["結束早於開始"]);
  });

  it("5-04 H4 500 ml：奶量異常", () => {
    expect(reasonAt("2026-11-26 10:05")).toEqual(["奶量異常"]);
  });

  it("5-05 H5 2026/11/27：格式錯誤", () => {
    expect(reasonAt("2026/11/27 09:10")).toEqual(["格式錯誤"]);
  });

  it("5-06 匯入 292 筆、拒絕 5 筆，合計 457 筆", () => {
    expect(result.rejected).toHaveLength(5);
    expect(result.events).toHaveLength(457);
  });

  it("5-07 每筆拒絕都有時間與錯誤類型", () => {
    for (const r of result.rejected) {
      expect(r.time).toBeTruthy();
      expect(["重複", "睡眠重疊", "結束早於開始", "奶量異常", "格式錯誤"]).toContain(r.reason);
    }
  });

  it("5-08 被拒絕的筆不進統計：11-20 起算 媽媽 96、爸爸 54", () => {
    expect(recorderCounts(result.events, "2026-11-20")).toEqual({ 媽媽: 96, 爸爸: 54 });
  });

  it("全部記錄者：系統 165、媽媽 181、爸爸 111", () => {
    const c = {};
    for (const e of result.events) c[e.by] = (c[e.by] ?? 0) + 1;
    expect(c).toEqual({ 系統: 165, 媽媽: 181, 爸爸: 111 });
  });

  it("不修改傳入的陣列", () => {
    expect(seed).toHaveLength(165);
    expect(history).toHaveLength(297);
  });
});

describe("US-5 其他規則", () => {
  it("5-09 再匯入一次 seed：165 筆全部重複，資料不變", () => {
    const r = importEvents(seed, seed);
    expect(r.rejected).toHaveLength(165);
    expect(r.rejected.every((x) => x.reason === "重複")).toBe(true);
    expect(r.events).toEqual(seed);
  });

  it("5-10 類型＋時間相同就算重複（記錄者、ml 不同也一樣），保留手機原本那筆", () => {
    const phone = [{ type: "feed", at: "2026-12-01 03:00", ml: 60, by: "媽媽" }];
    const r = importEvents(phone, [{ type: "feed", at: "2026-12-01 03:00", ml: 90, by: "爸爸" }]);
    expect(r.rejected.map((x) => x.reason)).toEqual(["重複"]);
    expect(r.events).toEqual(phone);
  });

  it("5-10 睡眠以類型＋開始時間判斷重複", () => {
    const phone = [{ type: "sleep", start: "2026-12-01 01:00", end: "2026-12-01 02:00", by: "媽媽" }];
    const r = importEvents(phone, [{ type: "sleep", start: "2026-12-01 01:00", end: "2026-12-01 03:00", by: "爸爸" }]);
    expect(r.rejected.map((x) => x.reason)).toEqual(["重複"]);
  });

  it("5-11 和手機既有睡眠重疊：保留手機原本的", () => {
    const phone = [{ type: "sleep", start: "2026-12-01 01:00", end: "2026-12-01 03:00", by: "媽媽" }];
    const r = importEvents(phone, [{ type: "sleep", start: "2026-12-01 00:30", end: "2026-12-01 02:00", by: "爸爸" }]);
    expect(r.rejected).toEqual([expect.objectContaining({ time: "2026-12-01 00:30", reason: "睡眠重疊" })]);
    expect(r.events).toEqual(phone);
  });

  it("睡眠首尾相接（03:00 結束、03:00 開始）不算重疊", () => {
    const phone = [{ type: "sleep", start: "2026-12-01 01:00", end: "2026-12-01 03:00", by: "媽媽" }];
    const r = importEvents(phone, [{ type: "sleep", start: "2026-12-01 03:00", end: "2026-12-01 04:00", by: "爸爸" }]);
    expect(r.rejected).toEqual([]);
    expect(r.events).toHaveLength(2);
  });

  it("5-12 「濕+便」轉為「便」後匯入", () => {
    const r = importEvents([], [{ type: "diaper", at: "2026-12-01 03:00", kind: "濕+便", by: "爸爸" }]);
    expect(r.rejected).toEqual([]);
    expect(r.events).toEqual([{ type: "diaper", at: "2026-12-01 03:00", kind: "便", by: "爸爸" }]);
  });

  it.each([
    ["未知類型", { type: "bath", at: "2026-12-01 03:00" }],
    ["未知尿布種類", { type: "diaper", at: "2026-12-01 03:00", kind: "乾" }],
    ["缺少時間", { type: "feed", ml: 60 }],
    ["奶量不是數字", { type: "feed", at: "2026-12-01 03:00", ml: "60" }],
    ["睡眠缺少結束", { type: "sleep", start: "2026-12-01 03:00" }],
  ])("格式錯誤：%s", (_, ev) => {
    expect(importEvents([], [ev]).rejected.map((x) => x.reason)).toEqual(["格式錯誤"]);
  });

  it.each([9, 301, 60.5])("奶量異常：%s ml", (ml) => {
    expect(importEvents([], [{ type: "feed", at: "2026-12-01 03:00", ml }]).rejected.map((x) => x.reason)).toEqual(["奶量異常"]);
  });

  it("匯入時沒有記錄者的紀錄補為「系統」", () => {
    const r = importEvents([], [{ type: "feed", at: "2026-12-01 03:00", ml: 60 }]);
    expect(r.events[0].by).toBe("系統");
  });
});

describe("5-13 匯入檔解析", () => {
  it("壞掉的 JSON：回傳錯誤，一筆都不匯入", () => {
    expect(parseImportFile("{ not json").ok).toBe(false);
  });

  it("沒有 events 陣列：回傳錯誤", () => {
    expect(parseImportFile('{"note":"x"}').ok).toBe(false);
  });

  it("題目包格式可以解析", () => {
    const r = parseImportFile(read("baby_history.json"));
    expect(r.ok).toBe(true);
    expect(r.events).toHaveLength(297);
  });
});

describe("審查修正：時間檢查", () => {
  it.each(["2026-02-30 03:00", "2026-13-01 03:00", "2026-12-01 25:00", "2026-12-01 03:60"])(
    "C5-6 不存在的時間 %s：格式錯誤",
    (at) => {
      expect(importEvents([], [{ type: "feed", at, ml: 60 }]).rejected.map((x) => x.reason)).toEqual(["格式錯誤"]);
    },
  );

  it("C5-6 睡眠結束時間不存在：格式錯誤", () => {
    const ev = { type: "sleep", start: "2026-12-01 23:00", end: "2026-12-01 25:30" };
    expect(importEvents([], [ev]).rejected.map((x) => x.reason)).toEqual(["格式錯誤"]);
  });

  it("晚於現在的紀錄不匯入（未來時間），之後仍可開始睡眠", () => {
    const now = new Date(2026, 11, 8, 12, 0);
    const r = importEvents([], [
      { type: "sleep", start: "2027-12-01 01:00", end: "2027-12-01 03:00", by: "爸爸" },
      { type: "feed", at: "2026-12-08 12:01", ml: 60, by: "爸爸" },
      { type: "feed", at: "2026-12-08 12:00", ml: 60, by: "爸爸" },
    ], now);
    expect(r.rejected).toEqual([
      { time: "2027-12-01 01:00", reason: "未來時間" },
      { time: "2026-12-08 12:01", reason: "未來時間" },
    ]);
    expect(r.events).toHaveLength(1);
    expect(startSleep(r.events, now, "媽媽").ok).toBe(true);
  });

  it("睡眠結束時間晚於現在也算未來時間", () => {
    const now = new Date(2026, 11, 8, 12, 0);
    const ev = { type: "sleep", start: "2026-12-08 11:00", end: "2026-12-08 13:00" };
    expect(importEvents([], [ev], now).rejected.map((x) => x.reason)).toEqual(["未來時間"]);
  });

  it("格式錯誤優先於未來時間", () => {
    const now = new Date(2026, 11, 8, 12, 0);
    expect(importEvents([], [{ type: "feed", at: "2027-02-30 03:00", ml: 60 }], now).rejected.map((x) => x.reason)).toEqual(["格式錯誤"]);
  });
});
