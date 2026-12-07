import { DEFAULT_BY } from "./presets.js";

const KEY = "baby-log.events";

export function normalizeSeed(json) {
  return json.events.map((e) => ({ ...e, by: e.by ?? DEFAULT_BY }));
}

export async function load() {
  const saved = localStorage.getItem(KEY);
  if (saved) return JSON.parse(saved);
  const res = await fetch("data/baby_seed.json");
  const events = normalizeSeed(await res.json());
  save(events);
  return events;
}

export function save(events) {
  localStorage.setItem(KEY, JSON.stringify(events));
}
