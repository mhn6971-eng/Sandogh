import { Redirect } from 'expo-router';

import Screen from '@/sections/fund-transactions/FundTransactionsScreen';
import { useAuth } from '@/shared/domain/auth';

export default function Route() {
  const { user } = useAuth();
  // عضو فقط اطلاعات خودش را می‌بیند — نه تراکنش‌های کل صندوق.
  if (user?.role === 'member') return <Redirect href="/member-report" />;
  return <Screen />;
}
