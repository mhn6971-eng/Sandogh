import { Redirect } from 'expo-router';

import Screen from '@/sections/breakdown/PaymentBreakdownScreen';
import { useAuth } from '@/shared/domain/auth';

export default function Route() {
  const { user } = useAuth();
  // عضو فقط اطلاعات خودش را می‌بیند — نه گزارش‌های کل صندوق.
  if (user?.role === 'member') return <Redirect href="/member-report" />;
  return <Screen />;
}
