import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/shared/components/tab-bar';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import { isStatuteApproved } from '@/sections/statute/statute-data';

export default function TabsLayout() {
  const { user } = useAuth();
  const { data } = useApp();

  // بدون ورود، هیچ صفحه‌ای از برنامه نمایش داده نمی‌شود.
  if (!user) {
    return <Redirect href="/" />;
  }

  // اولین ورود: تا تعریف رمز جدید، ورود به برنامه ممکن نیست.
  if (user.mustChangePassword) {
    return <Redirect href="/change-password" />;
  }

  // اولین باز شدن بعد از نصب (فقط اعضا): تا خواندن و تأیید اساسنامه، ورود به برنامه ممکن نیست.
  // حسابدار/مدیر اساسنامه نمی‌بینند — حسابدار از «تنظیمات» متن را ویرایش می‌کند.
  if (user.role === 'member' && !isStatuteApproved(user.username)) {
    return <Redirect href="/statute-agree" />;
  }

  // اولین ورود عضو: تا تکمیل شماره تماس/کد ملی/نام پدر، ورود به برنامه ممکن نیست.
  if (user.role === 'member' && user.memberId) {
    const me = data.members.find((m) => m.id === user.memberId);
    // با سرور یدک چیزی ذخیره نمی‌شود؛ تکمیل پروفایل می‌ماند برای ورود بعدی
    if (me && !me.profileCompletedAt && !user.standbyAt) {
      return <Redirect href="/complete-profile" />;
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AppTabBar {...props} />}>
        <Tabs.Screen name="home" />
        <Tabs.Screen name="payments" />
        <Tabs.Screen name="member-report" />
        <Tabs.Screen name="loans" />
        <Tabs.Screen name="loan-calc" />
        <Tabs.Screen name="loan-breakdown" />
        <Tabs.Screen name="payment-breakdown" />
        <Tabs.Screen name="loan-requests" />
        <Tabs.Screen name="messages" />
        <Tabs.Screen name="statute" />
        <Tabs.Screen name="expenses" />
        <Tabs.Screen name="balance" />
        <Tabs.Screen name="fund-transactions" />
        <Tabs.Screen name="fund-activity" />
        <Tabs.Screen name="cash" />
        <Tabs.Screen name="receipts-archive" />
        <Tabs.Screen name="profile" />
        <Tabs.Screen name="settings" />
      </Tabs>
    </View>
  );
}
