/** مسیر «expenses» — ورود اجباری */
import { Redirect } from 'expo-router';

import ExpensesScreen from '@/sections/expenses/ExpensesScreen';
import { useAuth } from '@/shared/domain/auth';

export default function ExpensesRoute() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;
  return <ExpensesScreen />;
}
