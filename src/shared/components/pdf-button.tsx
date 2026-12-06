/**
 * دکمهٔ «خروجی PDF» + سربرگ و استایل ناحیهٔ خروجی.
 * ناحیهٔ خروجی بیرون از صفحه رندر می‌شود ولی در PDF ثبت می‌شود.
 */

import { useRef, useState, type ElementRef, type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton } from '@/shared/components/ui';
import { FUND_NAME } from '@/shared/domain/seed';
import { alertDialog } from '@/shared/utils/dialog';
import { exportElementToPdf } from '@/shared/utils/pdf';
import { formatJalaliLong, todayISO } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';

type ViewElement = ElementRef<typeof View>;

export function useExportRef(): RefObject<ViewElement | null> {
  return useRef<ViewElement>(null);
}

export function PdfButton({
  captureRef,
  filename,
  label = 'خروجی PDF',
}: {
  captureRef: RefObject<ViewElement | null>;
  filename: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  const handle = async () => {
    if (Platform.OS !== 'web') {
      alertDialog('خروجی PDF', 'خروجی PDF در نسخهٔ وب/PWA در دسترس است.');
      return;
    }
    const element = captureRef.current as unknown as HTMLElement | null;
    if (!element) {
      alertDialog('خطا', 'محتوایی برای خروجی پیدا نشد.');
      return;
    }
    setBusy(true);
    try {
      await exportElementToPdf(element, filename);
    } catch {
      alertDialog('خطا', 'ساخت PDF ممکن نشد؛ دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  };

  return <AppButton label={busy ? 'در حال ساخت…' : `⬇ ${label}`} variant="secondary" onPress={handle} />;
}

/** سربرگ خروجی: نام صندوق، عنوان گزارش و تاریخ */
export function ExportHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 4, alignItems: 'flex-end' }}>
      <ThemedText style={{ fontSize: 18, fontWeight: '700' }}>{FUND_NAME}</ThemedText>
      <ThemedText style={{ fontSize: 14, fontWeight: '700' }}>{title}</ThemedText>
      {subtitle ? (
        <ThemedText type="small" themeColor="textSecondary">
          {subtitle}
        </ThemedText>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        تاریخ گزارش: {formatJalaliLong(todayISO())}
      </ThemedText>
    </View>
  );
}

export const exportAreaStyle = StyleSheet.create({
  // ناحیهٔ خروجی بیرون از دید کاربر رندر می‌شود ولی در PDF ثبت می‌شود.
  area: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 800,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
});
