/**
 * وضعیت سراسری اپ + عملیات روی داده‌ها؛ هر تغییر روی دستگاه ذخیره می‌شود.
 */

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { generateInstallments, uid } from '@/domain/loan';
import { emptyData, loadData, sampleData, saveData } from '@/domain/storage';
import type { AppData, Deposit, Loan, Member, Settings } from '@/domain/types';
import type { ISODate } from '@/utils/jalali';

export interface MemberInput {
  fullName: string;
  phone: string;
  joinedAt: ISODate;
  note: string;
}

export interface LoanInput {
  memberId: string;
  amount: number;
  issuedAt: ISODate;
  installmentCount: number;
  note: string;
}

export interface AppApi {
  data: AppData;
  hydrated: boolean;
  addMember: (input: MemberInput) => Member;
  updateMember: (id: string, patch: Partial<MemberInput>) => void;
  deleteMember: (id: string) => void;
  addDeposit: (input: Omit<Deposit, 'id'>) => void;
  deleteDeposit: (id: string) => void;
  addLoan: (input: LoanInput) => Loan;
  payInstallment: (loanId: string, installmentId: string, paidAt: ISODate, amount?: number) => void;
  cancelLoan: (loanId: string) => void;
  deleteLoan: (loanId: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  importJSON: (raw: string) => boolean;
  exportJSON: () => string;
  loadSample: () => void;
  resetAll: () => void;
}

const AppContext = createContext<AppApi | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(emptyData);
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
      // ذخیره‌سازی محلی شکست بخورد، داده‌های جلسهٔ جاری از بین نمی‌رود.
    });
  }, [data, hydrated]);

  const api = useMemo<AppApi>(
    () => ({
      data,
      hydrated,

      addMember: (input) => {
        const member: Member = { id: uid(), ...input };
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
          deposits: prev.deposits.filter((d) => d.memberId !== id),
          loans: prev.loans.filter((l) => l.memberId !== id),
        }));
      },

      addDeposit: (input) => {
        const deposit: Deposit = { id: uid(), ...input };
        setData((prev) => ({ ...prev, deposits: [...prev.deposits, deposit] }));
      },

      deleteDeposit: (id) => {
        setData((prev) => ({ ...prev, deposits: prev.deposits.filter((d) => d.id !== id) }));
      },

      addLoan: (input) => {
        const loan: Loan = {
          id: uid(),
          memberId: input.memberId,
          amount: input.amount,
          issuedAt: input.issuedAt,
          installmentCount: input.installmentCount,
          note: input.note,
          status: 'active',
          installments: [],
        };
        loan.installments = generateInstallments(loan.id, loan.amount, loan.installmentCount, loan.issuedAt);
        setData((prev) => ({ ...prev, loans: [...prev.loans, loan] }));
        return loan;
      },

      payInstallment: (loanId, installmentId, paidAt, amount) => {
        setData((prev) => ({
          ...prev,
          loans: prev.loans.map((loan) => {
            if (loan.id !== loanId) return loan;
            const installments = loan.installments.map((inst) => {
              if (inst.id !== installmentId) return inst;
              const remaining = Math.max(0, inst.amount - inst.paidAmount);
              const pay = Math.min(amount ?? remaining, remaining);
              return { ...inst, paidAmount: inst.paidAmount + pay, paidAt };
            });
            const fullyPaid = installments.every((i) => i.paidAmount >= i.amount);
            return { ...loan, installments, status: fullyPaid ? 'paid' : loan.status };
          }),
        }));
      },

      cancelLoan: (loanId) => {
        setData((prev) => ({
          ...prev,
          loans: prev.loans.map((l) => (l.id === loanId ? { ...l, status: 'cancelled' } : l)),
        }));
      },

      deleteLoan: (loanId) => {
        setData((prev) => ({ ...prev, loans: prev.loans.filter((l) => l.id !== loanId) }));
      },

      updateSettings: (patch) => {
        setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
      },

      importJSON: (raw) => {
        try {
          const parsed = JSON.parse(raw) as AppData;
          if (!parsed || !Array.isArray(parsed.members) || !Array.isArray(parsed.loans) || !Array.isArray(parsed.deposits)) {
            return false;
          }
          setData({
            version: 1,
            settings: parsed.settings ?? emptyData().settings,
            members: parsed.members,
            deposits: parsed.deposits,
            loans: parsed.loans,
          });
          return true;
        } catch {
          return false;
        }
      },

      exportJSON: () => JSON.stringify(data, null, 2),

      loadSample: () => setData(sampleData()),

      resetAll: () => setData(emptyData()),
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
