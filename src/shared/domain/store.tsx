/**
 * وضعیت سراسری اپ + عملیات روی داده‌ها؛ هر تغییر روی دستگاه ذخیره می‌شود.
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { ISODate } from '@/shared/utils/jalali';
import { todayISO } from '@/shared/utils/jalali';

import { seedData } from './seed';
import { loadData, saveData } from './storage';
import type { AppData, Member, Payment, PaymentMethod, PaymentReview } from './types';

export interface MemberInput {
  username: string;
  fullName: string;
  fatherName: string;
  shares: number;
  phone: string;
  nationalId: string;
  joinedAt: ISODate | null;
  baseUntilAban: number;
}

export interface PaymentInput {
  memberId: string;
  year: number;
  month: number;
  amount: number;
  depositDate: ISODate | null;
  method: PaymentMethod | null;
  trackingNumber: string | null;
  receiptImage: string | null;
  /** وضعیت تأیید؛ پیش‌فرض «در حال بررسی» تا حسابدار تأیید کند */
  review?: PaymentReview;
}

export type AddPaymentResult = { ok: true } | { ok: false; error: string };

export interface AppApi {
  data: AppData;
  hydrated: boolean;
  addMember: (input: MemberInput) => Member;
  updateMember: (id: string, patch: Partial<MemberInput>) => void;
  deleteMember: (id: string) => void;
  addPayment: (input: PaymentInput) => AddPaymentResult;
  deletePayment: (id: string) => void;
  /** تغییر وضعیت تأیید واریز توسط حسابدار/مدیر */
  setPaymentReview: (id: string, review: PaymentReview) => void;
  /** بروزرسانی و همگام‌سازی داده‌ها با نسخهٔ اصلی (فعلاً: بازخوانی از ذخیرهٔ دستگاه؛ بعداً با سرور) */
  syncData: () => Promise<void>;
}

const AppContext = createContext<AppApi | null>(null);

function nextMemberCode(members: Member[]): string {
  let max = 0;
  for (const m of members) {
    const n = Number(m.code.replace(/\D/g, ''));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `N${String(max + 1).padStart(3, '0')}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => seedData());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadData().then((loaded) => {
      if (cancelled) return;
      setData(loaded);
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveData(data).catch(() => {
      // اگر ذخیره‌سازی شکست بخورد، داده‌های جلسهٔ جاری از بین نمی‌رود.
    });
  }, [data, hydrated]);

  const api = useMemo<AppApi>(
    () => ({
      data,
      hydrated,

      addMember: (input) => {
        const code = nextMemberCode(data.members);
        const member: Member = {
          id: code,
          code,
          username: input.username,
          fullName: input.fullName,
          fatherName: input.fatherName,
          shares: input.shares,
          phone: input.phone,
          nationalId: input.nationalId,
          joinedAt: input.joinedAt,
          baseUntilAban: input.baseUntilAban,
        };
        setData((prev) => ({ ...prev, members: [...prev.members, member] }));
        return member;
      },

      updateMember: (id, patch) => {
        setData((prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        }));
      },

      deleteMember: (id) => {
        setData((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== id),
          payments: prev.payments.filter((p) => p.memberId !== id),
        }));
      },

      addPayment: (input) => {
        // «یک فیش را دو بار نشمار»: شمارهٔ پیگیری تکراری برای همان عضو و ماه پذیرفته نمی‌شود.
        if (input.trackingNumber) {
          const duplicate = data.payments.some(
            (p) =>
              p.memberId === input.memberId &&
              p.year === input.year &&
              p.month === input.month &&
              p.trackingNumber === input.trackingNumber,
          );
          if (duplicate) {
            return { ok: false, error: 'شمارهٔ پیگیری تکراری است؛ این فیش قبلاً ثبت شده است.' };
          }
        }

        const review: PaymentReview = input.review ?? 'pending';
        const payment: Payment = {
          id: `pay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          ...input,
          trackingNumber: input.trackingNumber || null,
          review,
          reviewedAt: review === 'pending' ? null : todayISO(),
        };
        setData((prev) => ({ ...prev, payments: [...prev.payments, payment] }));
        return { ok: true };
      },

      deletePayment: (id) => {
        setData((prev) => ({ ...prev, payments: prev.payments.filter((p) => p.id !== id) }));
      },

      setPaymentReview: (id, review) => {
        setData((prev) => ({
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === id ? { ...p, review, reviewedAt: review === 'pending' ? null : todayISO() } : p,
          ),
        }));
      },

      syncData: async () => {
        // فعلاً: بازخوانی داده‌های ذخیره‌شدهٔ دستگاه (همگام‌سازی بین تب‌ها/دستگاه‌ها).
        // در مرحلهٔ آنلاین: کشیدن داده‌ها از سرور (Supabase) و همگام‌سازی کامل.
        try {
          const loaded = await loadData();
          setData(loaded);
        } catch {
          // اگر خواندن شکست بخورد، داده‌های فعلی دست‌نخورده می‌مانند.
        }
      },
    }),
    [data, hydrated],
  );

  return <AppContext.Provider value={api}>{children}</AppContext.Provider>;
}

export function useApp(): AppApi {
  const api = useContext(AppContext);
  if (!api) throw new Error('useApp must be used inside AppProvider');
  return api;
}
