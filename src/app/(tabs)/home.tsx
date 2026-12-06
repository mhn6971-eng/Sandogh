import { Redirect } from 'expo-router';

import MembersScreen from '@/sections/members/MembersScreen';
import { useAuth } from '@/shared/domain/auth';

export default function Route() {
  const { user } = useAuth();
  // عضو به «گزارش من» می‌رود؛ لیست اعضا برای مدیر/حسابدار است.
  if (user?.role === 'member') return <Redirect href="/member-report" />;
  return <MembersScreen />;
}
