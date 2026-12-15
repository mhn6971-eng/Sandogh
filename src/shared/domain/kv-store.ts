/**
 * لایهٔ ذخیرهٔ محلی.
 * - مرورگر (وب): IndexedDB — کلید/مقدار (داده‌ها، ابرداده) و مخزن دسته‌ها (پوشه/کلیدهای پشتیبان).
 * - بدون IndexedDB یا خطا: AsyncStorage (رفتار قبلی).
 * داده‌های قدیمی در اولین خواندن خودکار به IndexedDB منتقل می‌شوند.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const DB_NAME = 'sandogh-shab';
const DB_VERSION = 2;
const STORE = 'kv';
const HANDLE_STORE = 'handles';

let dbPromise: Promise<IDBDatabase> | null = null;

function idbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(HANDLE_STORE)) db.createObjectStore(HANDLE_STORE);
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

function idbRequest<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = run(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

function idbPut(store: string, value: unknown, key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(value, key);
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
    const v = await idbRequest<unknown>(STORE, 'readonly', (s) => s.get(key));
    if (typeof v === 'string') return v;
    // مهاجرت یک‌باره از نسخهٔ قبلی
    const legacy = await legacyGet(key);
    if (legacy !== null) await idbPut(STORE, legacy, key);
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
    await idbPut(STORE, value, key);
  } catch {
    await AsyncStorage.setItem(key, value);
  }
}

/* ——— مخزن دسته‌ها: پوشهٔ پشتیبان و کلیدها (قابل‌ذخیره در IndexedDB) ——— */

export async function saveHandle(name: string, value: unknown): Promise<void> {
  await idbPut(HANDLE_STORE, value, name);
}

export async function loadHandle(name: string): Promise<unknown | null> {
  if (!idbAvailable()) return null;
  try {
    return (await idbRequest<unknown>(HANDLE_STORE, 'readonly', (s) => s.get(name))) ?? null;
  } catch {
    return null;
  }
}

export const saveFolderHandle = (h: unknown) => saveHandle('backup-folder', h);
export const loadFolderHandle = () => loadHandle('backup-folder');
export const saveDeviceKey = (k: unknown) => saveHandle('device-key', k);
export const loadDeviceKey = () => loadHandle('device-key');

/** فقط برای تست */
export function __resetKvForTests(): void {
  dbPromise = null;
}
