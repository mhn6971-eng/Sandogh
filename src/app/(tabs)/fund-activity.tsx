import { Redirect } from 'expo-router';

import Screen from '@/sections/fund-activity/FundActivityScreen';
import { useAuth } from '@/shared/domain/auth';

export default function Route() {
  const { user } = useAuth();
  // فقط حسابدار — بقیه به صفحهٔ اصلی برمی‌گردند
  if (user?.role !== 'accountant') return <Redirect href="/home" />;
  return <Screen />;
}
