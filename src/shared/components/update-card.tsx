/**
 * «بروزرسانی برنامه» — بررسی و به‌روزرسانی از همهٔ لینک‌های منتشرشده (فقط وب).
 * با زدن دکمه: نسخهٔ منتشرشده بررسی می‌شود؛ اگر جدیدتر باشد همه‌چیز تازه می‌شود
 * (کش‌ها پاک و برنامه دوباره بارگذاری می‌شود)؛ اگر به‌روز باشد، وضعیت لینک‌ها نمایش داده می‌شود.
 */

import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle } from '@/shared/components/ui';
import { SITE_ADDRESSES } from '@/shared/domain/mirror';
import { Spacing } from '@/theme/theme';

export const PUBLISHED_LINKS = [
  { label: 'سایت اصلی', url: SITE_ADDRESSES[0] },
  { label: 'سایت پشتیبان اول', url: SITE_ADDRESSES[1] },
  { label: 'سایت پشتیبان دوم', url: SITE_ADDRESSES[2] },
  { label: 'مخزن برنامه (GitHub)', url: 'https://github.com/mhn6971-eng/Sandogh' },
];

export function manifestBase(): string {
  const href =
    (typeof document !== 'undefined' && document.querySelector('link[rel="manifest"]')?.getAttribute('href')) ||
    '/manifest.json';
  return href.replace(/manifest\.json$/, '');
}

export async function hardRefresh(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await reg.update();
      reg.waiting?.postMessage('SKIP_WAITING');
    }
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    // بدون SW هم رفرش کافی است
  }
  // عبور از کش HTTP مرورگر (به‌خصوص index.html در گیت‌هاب) با آدرس تازه
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_v', String(Date.now()));
    window.location.replace(url.toString());
    return;
  } catch {
    window.location.reload();
  }
}

export function UpdateCard() {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const run = async () => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    setBusy(true);
    setStatus('در حال بررسی لینک‌ها…');
    try {
      // نسخهٔ منتشرشده (بدون کش) + وضعیت هر لینک
      const base = manifestBase();
      const res = await fetch(`${base}version.json?ts=${Date.now()}`, { cache: 'no-store' });
      const ver = res.ok ? await res.json() : null;

      const linkStates = await Promise.all(
        PUBLISHED_LINKS.map(async (l) => {
          try {
            const r = await fetch(l.url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' });
            return `${r.ok || r.type === 'opaque' ? '✅' : '⚠️'} ${l.label}`;
          } catch {
            return `⚠️ ${l.label}`;
          }
        }),
      );

      Alert.alert(
        'بروزرسانی برنامه',
        `${ver?.builtAt ? `آخرین نسخهٔ منتشرشده: ${String(ver.builtAt).slice(0, 16).replace('T', ' ')}\n` : ''}وضعیت لینک‌ها:\n${linkStates.join('\n')}\n\nبرنامه با آخرین نسخهٔ منتشرشده تازه می‌شود.`,
        [
          { text: 'انصراف', style: 'cancel', onPress: () => setStatus(null) },
          {
            text: 'به‌روزرسانی کن',
            onPress: () => {
              setStatus('در حال به‌روزرسانی…');
              void hardRefresh();
            },
          },
        ],
      );
      setStatus(null);
    } catch {
      setStatus('بررسی ممکن نشد؛ اینترنت را بررسی کنید و دوباره بزنید.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>بروزرسانی</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        با زدن این دکمه، برنامه به همهٔ لینک‌های منتشرشده (سایت و مخزن) وصل می‌شود و به آخرین نسخه
        به‌روز می‌شود.
      </ThemedText>
      <View>
        <AppButton label={busy ? 'در حال بررسی…' : '🔁 بروزرسانی برنامه'} onPress={() => void run()} />
      </View>
      {status ? (
        <ThemedText type="small" themeColor="textSecondary">
          {status}
        </ThemedText>
      ) : null}
    </Card>
  );
}
