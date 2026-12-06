/**
 * ذخیره‌سازی محلی داده‌ها روی دستگاه (AsyncStorage).
 * برای نسخهٔ آینده فقط همین لایه با Supabase جایگزین می‌شود.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { daysAgoISO } from '@/utils/jalali';

import { generateInstallments, uid } from './loan';
import type { AppData, Currency, Settings } from './types';

const STORAGE_KEY = 'sandogh:data:v1';

export const DEFAULT_SETTINGS: Settings = {
  fundName: 'صندوق قرض‌الحسنه',
  currency: 'EUR',
};

export function emptyData(): AppData {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    members: [],
    deposits: [],
    loans: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitize(parsed: unknown): AppData | null {
  if (!isRecord(parsed)) return null;
  if (!Array.isArray(parsed.members) || !Array.isArray(parsed.deposits) || !Array.isArray(parsed.loans)) {
    return null;
  }
  const settings = isRecord(parsed.settings) ? parsed.settings : {};
  const currency = settings.currency;
  return {
    version: 1,
    settings: {
      fundName: typeof settings.fundName === 'string' && settings.fundName ? settings.fundName : DEFAULT_SETTINGS.fundName,
      currency: currency === 'TOMAN' || currency === 'AFN' || currency === 'EUR' ? (currency as Currency) : DEFAULT_SETTINGS.currency,
    },
    members: parsed.members as AppData['members'],
    deposits: parsed.deposits as AppData['deposits'],
    loans: parsed.loans as AppData['loans'],
  };
}

export async function loadData(): Promise<AppData> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData();
    return sanitize(JSON.parse(raw)) ?? emptyData();
  } catch {
    return emptyData();
  }
}

export async function saveData(data: AppData): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export async function clearStorage(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

/** دادهٔ نمونه برای آشنایی با اپ */
export function sampleData(): AppData {
  const members = [
    { id: uid(), fullName: 'علی رضایی', phone: '0176 1234567', joinedAt: daysAgoISO(240), note: '' },
    { id: uid(), fullName: 'فاطمه احمدی', phone: '0151 2233445', joinedAt: daysAgoISO(200), note: '' },
    { id: uid(), fullName: 'محمد کریمی', phone: '0160 5566778', joinedAt: daysAgoISO(150), note: '' },
    { id: uid(), fullName: 'زهرا نوری', phone: '0175 9988776', joinedAt: daysAgoISO(120), note: '' },
  ];

  const deposits = [
    { id: uid(), memberId: members[0].id, amount: 2000, date: daysAgoISO(230), note: 'سرمایهٔ اولیه' },
    { id: uid(), memberId: members[1].id, amount: 1500, date: daysAgoISO(190), note: '' },
    { id: uid(), memberId: members[2].id, amount: 1200, date: daysAgoISO(140), note: '' },
    { id: uid(), memberId: members[3].id, amount: 800, date: daysAgoISO(110), note: '' },
    { id: uid(), memberId: members[0].id, amount: 300, date: daysAgoISO(60), note: 'ماهانه' },
    { id: uid(), memberId: members[1].id, amount: 300, date: daysAgoISO(30), note: 'ماهانه' },
  ];

  const loanA: AppData['loans'][number] = {
    id: uid(),
    memberId: members[2].id,
    amount: 2400,
    issuedAt: daysAgoISO(90),
    installmentCount: 6,
    note: 'وام درمان',
    status: 'active',
    installments: [],
  };
  loanA.installments = generateInstallments(loanA.id, loanA.amount, loanA.installmentCount, loanA.issuedAt);
  // دو قسط اول پرداخت شده‌اند
  for (let i = 0; i < 2; i++) {
    loanA.installments[i].paidAmount = loanA.installments[i].amount;
    loanA.installments[i].paidAt = daysAgoISO(30 - i * 30);
  }

  const loanB: AppData['loans'][number] = {
    id: uid(),
    memberId: members[3].id,
    amount: 1500,
    issuedAt: daysAgoISO(35),
    installmentCount: 5,
    note: '',
    status: 'active',
    installments: [],
  };
  loanB.installments = generateInstallments(loanB.id, loanB.amount, loanB.installmentCount, loanB.issuedAt);

  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    members,
    deposits,
    loans: [loanA, loanB],
  };
}
