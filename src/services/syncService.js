import { ref, set, update, push, remove } from "firebase/database";
import { db } from "../config/firebase";

const withTimeout = (promise, ms = 2500) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("FIREBASE_TIMEOUT")), ms)
    ),
  ]);

export const syncSet = async (path, payload, timeoutMs = 2500) => {
  try {
    await withTimeout(set(ref(db, path), payload), timeoutMs);
    return { synced: true, reason: "firebase" };
  } catch (err) {
    return { synced: false, reason: err?.message || "offline" };
  }
};

export const syncUpdate = async (updates, timeoutMs = 3000) => {
  try {
    await withTimeout(update(ref(db), updates), timeoutMs);
    return { synced: true, reason: "firebase" };
  } catch (err) {
    return { synced: false, reason: err?.message || "offline" };
  }
};

export const syncPush = async (path, payload, timeoutMs = 2500) => {
  try {
    const res = await withTimeout(push(ref(db, path), payload), timeoutMs);
    return { synced: true, key: res.key, reason: "firebase" };
  } catch (err) {
    return { synced: false, key: `local_${Date.now()}`, reason: err?.message || "offline" };
  }
};

export const syncRemove = async (path, timeoutMs = 2500) => {
  try {
    await withTimeout(remove(ref(db, path)), timeoutMs);
    return { synced: true, reason: "firebase" };
  } catch (err) {
    return { synced: false, reason: err?.message || "offline" };
  }
};
