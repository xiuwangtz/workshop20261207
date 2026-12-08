import { DEFAULT_BY } from "./presets.js";

const KEY = "baby-log.events";

export function normalizeSeed(json) {
  return json.events.map((e) => ({ ...e, by: e.by ?? DEFAULT_BY }));
}

export async function load() {
  const saved = localStorage.getItem(KEY);
  // 舊版允許「濕+便」，依決策一律轉為「便」
  if (saved) return JSON.parse(saved).map((e) => (e.kind === "濕+便" ? { ...e, kind: "便" } : e));
  const res = await fetch("data/baby_seed.json");
  const events = normalizeSeed(await res.json());
  save(events);
  return events;
}

export function save(events) {
  localStorage.setItem(KEY, JSON.stringify(events));
}
