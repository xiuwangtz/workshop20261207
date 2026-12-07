import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { normalizeSeed } from "../src/store.js";
import { openSleep, startSleep } from "../src/events.js";

const seed = JSON.parse(readFileSync(new URL("../data/baby_seed.json", import.meta.url), "utf-8"));

describe("載入 baby_seed.json", () => {
  const events = normalizeSeed(seed);

  it("165 筆，全部補上 by:系統", () => {
    expect(events).toHaveLength(165);
    expect(events.every((e) => e.by === "系統")).toBe(true);
  });

  it("沒有進行中的睡眠", () => {
    expect(openSleep(events)).toBeNull();
  });

  it("開始睡眠時間早於最後一段睡眠的結束會被擋下", () => {
    const lastEnd = events.filter((e) => e.type === "sleep").map((e) => e.end).sort().at(-1);
    const before = new Date(lastEnd.replace(" ", "T"));
    before.setMinutes(before.getMinutes() - 1);
    expect(startSleep(events, before).ok).toBe(false);
    const after = new Date(lastEnd.replace(" ", "T"));
    after.setMinutes(after.getMinutes() + 1);
    expect(startSleep(events, after).ok).toBe(true);
  });

  it("不修改原始 seed 物件", () => {
    expect(seed.events.some((e) => "by" in e)).toBe(false);
  });
});
