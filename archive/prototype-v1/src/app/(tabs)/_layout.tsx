import { Tabs } from 'expo-router/js-tabs';

import { AppTabBar } from '@/components/tab-bar';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="members" />
      <Tabs.Screen name="loans" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}
