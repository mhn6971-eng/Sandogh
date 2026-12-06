import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/shared/components/tab-bar';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="payments" />
      <Tabs.Screen name="monthly-report" />
      <Tabs.Screen name="member-report" />
    </Tabs>
  );
}
