/** مسیر «balance» — ورود اجباری */
import { Redirect } from 'expo-router';

import BalanceScreen from '@/sections/balance/BalanceScreen';
import { useAuth } from '@/shared/domain/auth';

export default function BalanceRoute() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;
  return <BalanceScreen />;
}
