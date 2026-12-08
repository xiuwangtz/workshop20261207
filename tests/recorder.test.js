import { describe, it, expect } from "vitest";
import { RECORDERS, getRecorder, setRecorder } from "../src/recorder.js";

// 模擬 localStorage
const fakeStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

describe("US-4 切換紀錄者", () => {
  it("記錄者選項為 媽媽 / 爸爸", () => {
    expect(RECORDERS).toEqual(["媽媽", "爸爸"]);
  });

  it("4-01 第一次打開預設為媽媽", () => {
    expect(getRecorder(fakeStorage())).toBe("媽媽");
  });

  it("4-03 切換成爸爸後重新整理（重新讀取）仍是爸爸", () => {
    const s = fakeStorage();
    setRecorder(s, "爸爸");
    expect(getRecorder(s)).toBe("爸爸");
  });

  it("只能切換成 媽媽 / 爸爸", () => {
    const s = fakeStorage();
    expect(() => setRecorder(s, "系統")).toThrow();
    expect(getRecorder(s)).toBe("媽媽");
  });

  it("儲存值被竄改成不合法的記錄者時，退回預設媽媽", () => {
    const s = fakeStorage();
    s.setItem("baby-log.recorder", "阿嬤");
    expect(getRecorder(s)).toBe("媽媽");
  });
});
