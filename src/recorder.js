import { RECORDERS } from "./presets.js";

export { RECORDERS };
const KEY = "baby-log.recorder";

export function getRecorder(storage) {
  const saved = storage.getItem(KEY);
  return RECORDERS.includes(saved) ? saved : RECORDERS[0];
}

export function setRecorder(storage, name) {
  if (!RECORDERS.includes(name)) throw new Error("記錄者只能是：" + RECORDERS.join("、"));
  storage.setItem(KEY, name);
}
