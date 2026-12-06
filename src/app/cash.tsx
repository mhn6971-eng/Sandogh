/** مسیر «cash» — ورود اجباری */
import { Redirect } from 'expo-router';

import CashScreen from '@/sections/cash/CashScreen';
import { useAuth } from '@/shared/domain/auth';

export default function CashRoute() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;
  return <CashScreen />;
}
