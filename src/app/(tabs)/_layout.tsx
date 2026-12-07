import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';

import { FilesFolder } from '@/shared/components/files-folder';
import { AppTabBar } from '@/shared/components/tab-bar';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';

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

  // اولین ورود عضو: تا تکمیل شماره تماس/کد ملی/نام پدر، ورود به برنامه ممکن نیست.
  if (user.role === 'member' && user.memberId) {
    const me = data.members.find((m) => m.id === user.memberId);
    if (me && !me.profileCompletedAt) {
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
        <Tabs.Screen name="expenses" />
        <Tabs.Screen name="balance" />
        <Tabs.Screen name="cash" />
        <Tabs.Screen name="receipts-archive" />
        <Tabs.Screen name="profile" />
        <Tabs.Screen name="settings" />
      </Tabs>
      {/* 📁 پوشهٔ فایل‌ها — گوشهٔ برنامه */}
      <FilesFolder />
    </View>
  );
}
