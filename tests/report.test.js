import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dailySummary, recorderCounts, toCSV } from "../src/report.js";
import { normalizeSeed } from "../src/store.js";

const seed = normalizeSeed(JSON.parse(readFileSync(new URL("../data/baby_seed.json", import.meta.url), "utf-8")));

describe("US-3 每日摘要", () => {
  it("3-01 起始日 11-30 自動往後抓 7 天（含起始日）", () => {
    const rows = dailySummary(seed, "2026-11-30");
    expect(rows.map((r) => r.date)).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06",
    ]);
  });

  it("3-02 每日數字與題目包一致（睡眠跨午夜拆開計算）", () => {
    const rows = dailySummary(seed, "2026-11-30");
    expect(rows.map(({ date, feedCount, feedMl, diaperCount, wet, poop, sleepMinutes }) =>
      [date.slice(5), feedCount, feedMl, diaperCount, wet, poop, sleepMinutes])).toEqual([
      ["11-30", 8, 650, 8, 7, 1, 854],
      ["12-01", 8, 560, 7, 5, 2, 764],
      ["12-02", 8, 560, 7, 4, 3, 744],
      ["12-03", 9, 690, 6, 3, 3, 833],
      ["12-04", 8, 640, 7, 7, 0, 852],
      ["12-05", 8, 660, 7, 4, 3, 906],
      ["12-06", 9, 720, 7, 4, 3, 953],
    ]);
  });

  it("3-04 起始日 12-01：範圍到 12-07，12-07 只有 130 分鐘睡眠", () => {
    const rows = dailySummary(seed, "2026-12-01");
    expect(rows.at(-1)).toMatchObject({ date: "2026-12-07", feedCount: 0, feedMl: 0, diaperCount: 0, sleepMinutes: 130 });
  });

  it("3-05 23:00 到隔天 01:00 的睡眠，兩天各算 60 分鐘", () => {
    const ev = [{ type: "sleep", start: "2026-12-01 23:00", end: "2026-12-02 01:00", by: "媽媽" }];
    const rows = dailySummary(ev, "2026-12-01");
    expect(rows[0].sleepMinutes).toBe(60);
    expect(rows[1].sleepMinutes).toBe(60);
  });

  it("3-06 範圍最後一天跨出範圍的睡眠，只算到 24:00", () => {
    const ev = [{ type: "sleep", start: "2026-12-07 23:00", end: "2026-12-08 02:00", by: "媽媽" }];
    const rows = dailySummary(ev, "2026-12-01");
    expect(rows).toHaveLength(7);
    expect(rows[6].sleepMinutes).toBe(60);
  });

  it("3-06 範圍開始前一天跨進來的睡眠，只算 00:00 之後", () => {
    const ev = [{ type: "sleep", start: "2026-11-30 22:00", end: "2026-12-01 01:30", by: "媽媽" }];
    expect(dailySummary(ev, "2026-12-01")[0].sleepMinutes).toBe(90);
  });

  it("3-07 尚未結束的睡眠不計入", () => {
    const ev = [{ type: "sleep", start: "2026-12-01 10:00", end: null, by: "媽媽" }];
    expect(dailySummary(ev, "2026-12-01")[0].sleepMinutes).toBe(0);
    expect(recorderCounts(ev, "2026-12-01")).toEqual({});
  });

  it("3-09 沒有紀錄的範圍：7 列全為 0", () => {
    const rows = dailySummary([], "2026-01-01");
    expect(rows).toHaveLength(7);
    for (const r of rows) expect(r).toMatchObject({ feedCount: 0, feedMl: 0, diaperCount: 0, wet: 0, poop: 0, sleepMinutes: 0 });
  });
});

describe("US-3 / US-4 記錄者統計（只算選定的 7 天）", () => {
  it("3-03 seed 11-30 起算：系統 164 筆（12-07 00:10 那段睡眠不算）", () => {
    expect(recorderCounts(seed, "2026-11-30")).toEqual({ 系統: 164 });
  });

  it("4-05 12-07 起算：系統 1 筆、爸爸 1 筆", () => {
    const ev = [...seed, { type: "feed", at: "2026-12-07 09:00", ml: 60, by: "爸爸" }];
    expect(recorderCounts(ev, "2026-12-07")).toEqual({ 系統: 1, 爸爸: 1 });
  });

  it("跨日睡眠以開始時間判斷屬於哪一天，只算 1 筆", () => {
    const ev = [{ type: "sleep", start: "2026-12-01 23:00", end: "2026-12-02 01:00", by: "媽媽" }];
    expect(recorderCounts(ev, "2026-12-01")).toEqual({ 媽媽: 1 });
    expect(recorderCounts(ev, "2026-12-02")).toEqual({});
  });
});

describe("US-3 CSV", () => {
  it("3-08 開頭有 BOM（Excel 中文不亂碼），標題列加 7 列資料，數字與畫面一致", () => {
    const rows = dailySummary(seed, "2026-11-30");
    const csv = toCSV(rows);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).trim().split(/\r?\n/);
    expect(lines).toHaveLength(8);
    expect(lines[0]).toBe("日期,餵奶次數,餵奶總量(ml),尿布數,濕,便,睡眠時數");
    expect(lines[1]).toBe("2026-11-30,8,650,8,7,1,14.23");
  });
});

describe("3-10 不做醫療判斷", () => {
  it("摘要只有數字欄位，沒有評語或建議", () => {
    const row = dailySummary(seed, "2026-11-30")[0];
    expect(Object.keys(row).sort()).toEqual(
      ["date", "diaperCount", "feedCount", "feedMl", "poop", "sleepMinutes", "wet"].sort(),
    );
  });
});
