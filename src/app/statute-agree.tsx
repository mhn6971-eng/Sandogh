/**
 * دروازهٔ «اولین باز شدن بعد از نصب» — تا خواندن و تأیید اساسنامه،
 * ورود به برنامه ممکن نیست (بدون نوار تب؛ فقط دکمهٔ «قبول دارم»).
 */

import { Redirect } from 'expo-router';

import StatuteScreen from '@/sections/statute/StatuteScreen';
import { useAuth } from '@/shared/domain/auth';

export default function Route() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/" />;
  return <StatuteScreen gate />;
}
