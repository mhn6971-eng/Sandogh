/**
 * مدل‌های دادهٔ اپ «صندوق قرض‌الحسنه».
 */

import type { ISODate } from '@/utils/jalali';

export type { ISODate };

export type Currency = 'EUR' | 'TOMAN' | 'AFN';

export interface Member {
  id: string;
  fullName: string;
  phone: string;
  joinedAt: ISODate;
  note: string;
}

export interface Deposit {
  id: string;
  memberId: string;
  amount: number;
  date: ISODate;
  note: string;
}

export interface Installment {
  id: string;
  index: number;
  dueDate: ISODate;
  amount: number;
  paidAmount: number;
  paidAt: ISODate | null;
}

export type LoanStatus = 'active' | 'paid' | 'cancelled';

export interface Loan {
  id: string;
  memberId: string;
  amount: number;
  issuedAt: ISODate;
  installmentCount: number;
  note: string;
  status: LoanStatus;
  installments: Installment[];
}

export interface Settings {
  fundName: string;
  currency: Currency;
}

export interface AppData {
  version: 1;
  settings: Settings;
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
}
