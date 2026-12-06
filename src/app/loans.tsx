/** مسیر «loans» — ورود اجباری */
import { Redirect } from 'expo-router';

import LoansScreen from '@/sections/loans/LoansScreen';
import { useAuth } from '@/shared/domain/auth';

export default function LoansRoute() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;
  return <LoansScreen />;
}
