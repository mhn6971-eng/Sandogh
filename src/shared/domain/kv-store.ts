/**
 * لایهٔ ذخیرهٔ کلید/مقدار محلی.
 * - مرورگر (وب): IndexedDB — حجم بزرگ‌تر از localStorage (عکس فیش‌ها) و پایدارتر.
 * - در صورت نبود IndexedDB یا خطا: AsyncStorage (همان رفتار قبلی).
 * داده‌های قدیمی (AsyncStorage/localStorage) در اولین خواندن، خودکار به IndexedDB منتقل می‌شوند.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const DB_NAME = 'sandogh-shab';
const DB_VERSION = 1;
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function idbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function idbGet(key: string): Promise<string | null> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbSet(key: string, value: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

/** مقدار قدیمی در AsyncStorage (در وب = localStorage) */
async function legacyGet(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function kvGet(key: string): Promise<string | null> {
  if (!idbAvailable()) return legacyGet(key);
  try {
    const v = await idbGet(key);
    if (v !== null) return v;
    // مهاجرت یک‌باره از نسخهٔ قبلی
    const legacy = await legacyGet(key);
    if (legacy !== null) {
      await idbSet(key, legacy);
    }
    return legacy;
  } catch {
    return legacyGet(key);
  }
}

export async function kvSet(key: string, value: string): Promise<void> {
  if (!idbAvailable()) {
    await AsyncStorage.setItem(key, value);
    return;
  }
  try {
    await idbSet(key, value);
  } catch {
    await AsyncStorage.setItem(key, value);
  }
}

/** فقط برای تست: اتصال و کش را بازنشانی می‌کند */
export function __resetKvForTests(): void {
  dbPromise = null;
}
