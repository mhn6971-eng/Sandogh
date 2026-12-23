/** شمار پیام‌های خوانده‌نشدهٔ یک کاربر — برای نشان منو و تنظیمات */
import type { AppData, UserRole } from './types';

export function unreadMessageCount(data: AppData, user: { username: string; role: UserRole; memberId: string | null } | null | undefined): number {
  if (!user) return 0;
  return data.messages.filter((m) => {
    const mine = user.role === 'member' ? m.to === 'member' && (m.toMemberId === null || m.toMemberId === user.memberId) : m.to === user.role;
    return mine && !m.readBy.includes('*') && !m.readBy.includes(user.username);
  }).length;
}
