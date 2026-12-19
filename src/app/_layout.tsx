import { DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';

import { AuthProvider, useAuth } from '@/shared/domain/auth';
import { AppProvider, useApp } from '@/shared/domain/store';
import { OnboardingTour } from '@/shared/components/onboarding';
import { PendingReviewBanner } from '@/shared/components/pending-review-banner';
import { AutoSyncRunner } from '@/shared/components/auto-sync-runner';
import { LocalAutoBackupRunner } from '@/shared/components/local-auto-backup-runner';
import { DailyOverdueReportRunner } from '@/shared/components/daily-overdue-report-runner';
import { SyncStatusBanner } from '@/shared/components/sync-status';
import { DialogHost } from '@/shared/components/dialog-host';
import { ExitGuard } from '@/shared/components/exit-guard';
import { InstallPrompt } from '@/shared/components/install-prompt';
import { LockScreen } from '@/shared/components/lock-screen';
import { NewMessageModal } from '@/shared/components/new-message-modal';
import { ReminderRunner } from '@/shared/components/reminder-runner';
import { UpdateBanner } from '@/shared/components/update-banner';
import { useTheme } from '@/theme/use-theme';
import { failoverIfUnreachable } from '@/shared/domain/mirror';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { hydrated } = useApp();
  const { hydrated: authHydrated } = useAuth();
  const theme = useTheme();

  useEffect(() => {
    if (hydrated && authHydrated) {
      SplashScreen.hideAsync();
    }
  }, [hydrated, authHydrated]);

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="dark" />
      {/* نوار وضعیت اتصال/همگام‌سازی بالای برنامه (استاندارد موبایل) */}
      <SyncStatusBanner />
      <PendingReviewBanner />
      <View style={{ flex: 1 }}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.background },
          }}
        />
      </View>
      <NewMessageModal />
      <UpdateBanner />
      <AutoSyncRunner />
      <LocalAutoBackupRunner />
      <DailyOverdueReportRunner />
      <ReminderRunner />
      <OnboardingTour />
      <LockScreen />
    </View>
  );
}

export default function RootLayout() {
  // «ریداندانت»: اگر آدرس اصلی جواب نداد، خودکار به آدرس پشتیبان می‌رود (فقط وب)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    void failoverIfUnreachable(window.sessionStorage, (href) => window.location.replace(href));
  }, []);

  // برنامه همیشه «روشن» است (theme.ts) — از تم دستگاه/مرورگر پیروی نمی‌کند
  // تا در حالت تاریک سیستم، رنگ‌ها به‌هم نریزد.
  return (
    <ThemeProvider value={DefaultTheme}>
      <AppProvider>
        <AuthProvider>
          <RootNavigator />
          <DialogHost />
          <ExitGuard />
          <InstallPrompt />
        </AuthProvider>
      </AppProvider>
    </ThemeProvider>
  );
}
