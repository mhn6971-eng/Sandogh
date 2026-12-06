/**
 * ذخیره‌سازی محلی داده‌ها روی دستگاه (AsyncStorage).
 * برای نسخهٔ آینده فقط همین لایه با Supabase جایگزین می‌شود.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { seedData, SETTINGS } from './seed';
import type { AppData, Member, Payment } from './types';

const STORAGE_KEY = 'sandogh-shab:data:v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function sanitize(parsed: unknown): AppData | null {
  if (!isRecord(parsed)) return null;
  if (!Array.isArray(parsed.members) || !Array.isArray(parsed.payments)) return null;

  const members: Member[] = [];
  for (const m of parsed.members) {
    if (!isRecord(m)) return null;
    if (typeof m.id !== 'string' || typeof m.fullName !== 'string') return null;
    const shares = Number(m.shares) > 0 ? Number(m.shares) : 1;
    const base = Number(m.baseUntilAban);
    members.push({
      id: m.id,
      code: str(m.code) || m.id,
      username: str(m.username),
      fullName: m.fullName,
      fatherName: str(m.fatherName),
      shares,
      phone: str(m.phone),
      nationalId: str(m.nationalId),
      joinedAt: typeof m.joinedAt === 'string' && m.joinedAt ? m.joinedAt : null,
      baseUntilAban: base > 0 ? base : shares * SETTINGS.basePerShareUntilAban1405,
    });
  }

  const payments: Payment[] = [];
  for (const p of parsed.payments) {
    if (!isRecord(p)) return null;
    if (typeof p.id !== 'string' || typeof p.memberId !== 'string') return null;
    const amount = Number(p.amount);
    const year = Number(p.year);
    const month = Number(p.month);
    if (!(amount > 0) || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
    payments.push({
      id: p.id,
      memberId: p.memberId,
      year,
      month,
      amount,
      depositDate: typeof p.depositDate === 'string' ? p.depositDate : null,
      method: p.method === 'card' || p.method === 'sheba' || p.method === 'hesab' ? p.method : null,
      trackingNumber: typeof p.trackingNumber === 'string' && p.trackingNumber ? p.trackingNumber : null,
      receiptImage: typeof p.receiptImage === 'string' && p.receiptImage ? p.receiptImage : null,
      // داده‌های قدیمی بدون وضعیت تأیید → «تأییدشده» (قبلاً در حساب‌ها لحاظ می‌شدند)
      review: p.review === 'pending' || p.review === 'confirmed' || p.review === 'rejected' ? p.review : 'confirmed',
      reviewedAt: typeof p.reviewedAt === 'string' && p.reviewedAt ? p.reviewedAt : null,
    });
  }

  return {
    version: 1,
    settings: { ...SETTINGS },
    members,
    payments,
  };
}

export async function loadData(): Promise<AppData> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return seedData();
    return sanitize(JSON.parse(raw)) ?? seedData();
  } catch {
    return seedData();
  }
}

export async function saveData(data: AppData): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
