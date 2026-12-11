/**
 * نصب خودکار برنامه (PWA):
 * - اندروید/کروم: به‌محض باز شدن لینک، گفت‌وگوی تم‌دار «نصب برنامه» نمایش داده می‌شود
 *   و با یک لمس، نصب انجام می‌شود (beforeinstallprompt).
 * - آیفون: راهنمای سه‌مرحله‌ای «Add to Home Screen».
 * - مرورگرهای داخلی (تلگرام/واتس‌اپ/اینستاگرام): راهنمای باز کردن در کروم.
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { AppButton, Card } from '@/shared/components/ui';
import { ThemedText } from '@/shared/components/themed-text';
import { alertDialog } from '@/shared/utils/dialog';

const PROMPTED_KEY = 'sandogh:install:prompted-v1';
const SNOOZE_KEY = 'sandogh:install:snooze:v1';

// ثبت زودهنگام رویداد نصب — حتی اگر قبل از بارگذاری React بیاید از دست نمی‌رود
let savedPrompt: { prompt: () => void | Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    savedPrompt = e as unknown as typeof savedPrompt;
  });
}

type DeferredPrompt = {
  prompt: () => void | Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type Mode = 'install' | 'ios' | 'inapp' | 'manual';

function isStandalone(): boolean {
  if (typeof window === 'undefined') return true;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectMode(ua: string): Mode {
  if (/Instagram|FBAN|FBAV|Line\/|Telegram|WhatsApp|Snapchat|Twitter/i.test(ua)) return 'inapp';
  if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
  return 'install';
}

export function InstallPrompt() {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<Mode>('install');
  const [hasPrompt, setHasPrompt] = useState(() => savedPrompt !== null);
  const deferredRef = useRef<DeferredPrompt | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (isStandalone()) return; // از قبل نصب شده
    if (localStorage.getItem(PROMPTED_KEY) === '1') return; // نصب شده
    if (sessionStorage.getItem(SNOOZE_KEY) === '1') return; // در این بازدید «بعداً» زده شده

    const m = detectMode(navigator.userAgent);
    const modeTimer = setTimeout(() => setMode(m), 0);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredRef.current = e as unknown as DeferredPrompt;
      setHasPrompt(true);
      if (localStorage.getItem(PROMPTED_KEY) !== '1' && !isStandalone()) {
        setVisible(true); // پیام نصب، خودکار
      }
    };
    const onInstalled = () => {
      localStorage.setItem(PROMPTED_KEY, '1');
      setVisible(false);
      alertDialog('نصب شد ✓', 'حالا می‌توانید برنامه را از صفحهٔ اصلی گوشی باز کنید.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    if (savedPrompt) {
      deferredRef.current = savedPrompt; // رویداد قبلاً آمده بود
    }

    // پیام نصب همیشه دیده شود: حتی اگر رویداد beforeinstallprompt نیامد، راهنمای نصب نمایش داده می‌شود
    const t = setTimeout(() => {
      if (localStorage.getItem(PROMPTED_KEY) !== '1' && sessionStorage.getItem(SNOOZE_KEY) !== '1' && !isStandalone()) {
        setVisible(true);
      }
    }, m === 'install' ? 3200 : 2500);
    return () => {
      clearTimeout(t);
      clearTimeout(modeTimer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = () => {
    sessionStorage.setItem(SNOOZE_KEY, '1'); // فقط تا بازدید بعدی پنهان بماند
    setVisible(false);
  };

  const installNow = async () => {
    const dp = deferredRef.current;
    setVisible(false);
    if (!dp) {
      // رویداد نصب در دسترس نیست — راهنمای دستی
      setMode('manual');
      setVisible(true);
      return;
    }
    try {
      await dp.prompt();
      const choice = await dp.userChoice;
      if (choice.outcome === 'accepted') {
        localStorage.setItem(PROMPTED_KEY, '1');
      } else {
        deferredRef.current = null;
        sessionStorage.setItem(SNOOZE_KEY, '1');
      }
    } catch {
      deferredRef.current = null;
    }
  };

  if (!visible) return null;

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={dismiss}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(10,18,40,0.5)' }]}>
        <Card style={[styles.card, { borderColor: theme.primary, backgroundColor: theme.backgroundElement }]}>
          {(mode === 'install' || mode === 'manual') && (
            <>
              <ThemedText type="subtitle" style={{ color: theme.text, textAlign: 'center' }}>
                📱 نصب برنامهٔ صندوق روی گوشی
              </ThemedText>
              {hasPrompt ? (
                <>
                  <ThemedText type="default" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                    برای دسترسی سریع‌تر، برنامه را روی گوشی خود نصب کنید. فقط یک لمس!
                  </ThemedText>
                  <AppButton label="📲 نصب برنامه" variant="primary" onPress={installNow} />
                </>
              ) : (
                <>
                  <ThemedText type="default" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                    برای نصب برنامه:{'\n'}۱) دکمهٔ منوی مرورگر (⋮) کنار آدرس را بزنید{'\n'}۲) گزینهٔ «نصب و ایجاد میانبر» یا
                    «نصب برنامه» را انتخاب کنید{'\n'}۳) «نصب» را بزنید
                  </ThemedText>
                  <AppButton label="متوجه شدم" variant="primary" onPress={dismiss} />
                </>
              )}
              <AppButton label="بعداً" variant="ghost" onPress={dismiss} />
            </>
          )}
          {mode === 'ios' && (
            <>
              <ThemedText type="subtitle" style={{ color: theme.text, textAlign: 'center' }}>
                📱 نصب برنامه روی آیفون
              </ThemedText>
              <ThemedText type="default" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                ۱) دکمهٔ «اشتراک‌گذاری» پایین صفحه (مربع با فلش) را بزنید{'\n'}
                ۲) گزینهٔ «Add to Home Screen» را پیدا و بزنید{'\n'}
                ۳) دکمهٔ «Add» بالای صفحه را بزنید
              </ThemedText>
              <AppButton label="متوجه شدم" variant="primary" onPress={dismiss} />
            </>
          )}
          {mode === 'inapp' && (
            <>
              <ThemedText type="subtitle" style={{ color: theme.text, textAlign: 'center' }}>
                🌐 برای نصب، در کروم باز کنید
              </ThemedText>
              <ThemedText type="default" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                این لینک داخل برنامهٔ دیگری باز شده است.{'\n'}
                لینک را کپی کنید و در مرورگر «کروم» باز کنید تا پیام نصب نمایش داده شود.
              </ThemedText>
              <AppButton
                label="کپی لینک"
                variant="primary"
                onPress={() => {
                  void navigator.clipboard?.writeText(window.location.href);
                  dismiss();
                }}
              />
              <AppButton label="بعداً" variant="ghost" onPress={dismiss} />
            </>
          )}
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 2,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
});
