import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { AuthProvider, useAuth } from '@/shared/domain/auth';
import { AppProvider, useApp } from '@/shared/domain/store';
import { UpdateBanner } from '@/shared/components/update-banner';
import { useTheme } from '@/theme/use-theme';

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
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
        }}
      />
      <UpdateBanner />
    </>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <AppProvider>
          <RootNavigator />
        </AppProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
