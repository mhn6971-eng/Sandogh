/**
 * دکمهٔ «خروجی PDF» + سربرگ و استایل ناحیهٔ خروجی.
 * ناحیهٔ خروجی بیرون از صفحه رندر می‌شود ولی در PDF ثبت می‌شود.
 * خروجی در «پیش‌نمایش داخل برنامه» (تمام‌صفحه) نشان داده می‌شود + دکمهٔ دانلود —
 * تا در همهٔ مرورگرها (حتی مرورگرهای داخلی که تب/دانلود را مسدود می‌کنند) حتماً دیده شود.
 */

import { useRef, useState, type ElementRef, type ReactNode, type RefObject } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, TableHead, ZebraRow } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import { FUND_NAME } from '@/shared/domain/seed';
import { useApp } from '@/shared/domain/store';
import { alertDialog } from '@/shared/utils/dialog';
import { baleConfigured, baleSendOutcome, sendBaleDocument } from '@/shared/utils/bale';
import { exportElementToPdf, type PdfResult } from '@/shared/utils/pdf';
import { formatRialOnly, formatTomanHuman } from '@/shared/utils/format';
import { formatJalaliLong, todayISO } from '@/shared/utils/jalali';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

type ViewElement = ElementRef<typeof View>;

/** لوگوی صندوق — در سربرگ همهٔ خروجی‌های PDF چاپ می‌شود */
const LOGO = require('@/assets/images/logo-truck-road.png');

export function useExportRef(): RefObject<ViewElement | null> {
  return useRef<ViewElement>(null);
}

/** پیش‌نمایش PDF داخل برنامه (وب) */
function PdfPreviewModal({ result, onClose }: { result: PdfResult | null; onClose: () => void }) {
  const theme = useTheme();

  return (
    <Modal visible={result !== null} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={[styles.previewContainer, { backgroundColor: theme.background }]}>
        <View style={styles.previewHeader}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle" style={{ fontSize: 18 }}>خروجی PDF آماده شد ✓</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {result?.filename}
            </ThemedText>
          </View>
          <AppButton
            label="⬇ دانلود"
            variant="secondary"
            onPress={() => {
              if (!result) return;
              const a = document.createElement('a');
              a.href = result.url;
              a.download = result.filename;
              a.rel = 'noopener';
              document.body.appendChild(a);
              a.click();
              a.remove();
            }}
          />
          <AppButton label="بستن ✕" onPress={onClose} />
        </View>
        <ThemedText type="small" themeColor="textSecondary" style={{ paddingHorizontal: Spacing.three }}>
          💡 اگر پیش‌نمایش سفید بود، نگران نباشید — «⬇ دانلود» را بزنید؛ فایل PDF سالم است.
        </ThemedText>
        {result && Platform.OS === 'web' ? (
          <iframe
            src={result.url}
            title={result.filename}
            style={{ flex: 1, width: '100%', border: 'none', backgroundColor: '#ffffff' }}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

export function PdfButton({
  captureRef,
  filename,
  label = 'خروجی PDF',
  guardMessage,
}: {
  captureRef: RefObject<ViewElement | null>;
  filename: string;
  label?: string;
  /** اگر پر شود، به‌جای خروجی خالی، همین پیام نشان داده می‌شود (مثلاً «اول عضو را انتخاب کنید») */
  guardMessage?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PdfResult | null>(null);

  const handle = async () => {
    if (guardMessage) {
      alertDialog('خروجی PDF', guardMessage);
      return;
    }
    if (Platform.OS !== 'web') {
      alertDialog('خروجی PDF', 'خروجی PDF در نسخهٔ وب/PWA در دسترس است.');
      return;
    }
    const element = captureRef.current as unknown;
    if (!element) {
      alertDialog('خطا', 'محتوایی برای خروجی پیدا نشد. صفحه را باز و دوباره تلاش کنید.');
      return;
    }
    setBusy(true);
    try {
      const res = await exportElementToPdf(element, filename);
      setResult(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      alertDialog('خطا در ساخت PDF', `${message}\n\nاگر این پیام را می‌بینید، متن دقیق آن را برای پشتیبانی بفرستید.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AppButton label={busy ? 'در حال ساخت…' : `⬇ ${label}`} variant="secondary" onPress={handle} disabled={busy} />
      <PdfPreviewModal result={result} onClose={() => setResult(null)} />
    </>
  );
}

/**
 * سربرگ خروجی (استاندارد چاپ A4): لوگو کنار نام صندوق، عنوان گزارش و تاریخ
 * (چیدمان جمع‌وجور راست‌چین — مثل نسخه‌های قبلی) + خط تزئینی دو رنگ زیر آن.
 */
/**
 * خلاصهٔ سربرگ به‌صورت جدول مرتب: هر «برچسب: مقدار» داخل کادر کوچک (دو ستونه)،
 * بقیهٔ متن‌ها تمام‌عرض. جدا کننده‌ها: خط جدید یا «·».
 */
function HeaderFacts({ text }: { text: string }) {
  const parts = text
    .split(/\n| · /)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <View style={{ alignSelf: 'stretch', flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>
      {parts.map((part, i) => {
        const colon = part.indexOf(':');
        if (colon < 0) {
          return (
            <ThemedText key={`hf${i}`} type="small" themeColor="textSecondary" style={{ width: '100%' }}>
              {part}
            </ThemedText>
          );
        }
        return (
          <View
            key={`hf${i}`}
            style={{
              width: '48%',
              borderWidth: 1,
              borderColor: '#d1d5db',
              borderRadius: 6,
              paddingHorizontal: 8,
              paddingVertical: 4,
              gap: 1,
            }}>
            <ThemedText type="small" themeColor="textSecondary">
              {part.slice(0, colon).trim()}
            </ThemedText>
            <ThemedText type="smallBold" style={{ flexShrink: 1 }}>
              {part.slice(colon + 1).trim()}
            </ThemedText>
          </View>
        );
      })}
    </View>
  );
}

/** کارت خلاصهٔ سربرگ: برچسب + مبلغ ریال + معادل تومان (مثل کارت‌های اصلی برنامه) */
export type ExportFact = { label: string; value: number; wide?: boolean };

function ExportFacts({ facts }: { facts: ExportFact[] }) {
  return (
    <View style={{ alignSelf: 'stretch', flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6 }}>
      {facts.map((f, i) => (
        <View
          key={`ef${i}`}
          style={{
            width: f.wide ? '100%' : '48%',
            borderWidth: 1,
            borderColor: '#d1d5db',
            borderRadius: 6,
            paddingHorizontal: 8,
            paddingVertical: 4,
            gap: 1,
            alignItems: 'flex-end',
          }}>
          <ThemedText type="small" themeColor="textSecondary">
            {f.label}
          </ThemedText>
          <ThemedText type="smallBold">{formatRialOnly(f.value)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatTomanHuman(f.value)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

export function ExportHeader({ title, subtitle, facts }: { title: string; subtitle?: string; facts?: ExportFact[] }) {
  return (
    <View style={{ gap: 4, alignItems: 'flex-end' }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
        <Image source={LOGO} style={styles.letterheadLogo} resizeMode="cover" />
        <ThemedText style={{ fontSize: 18, fontWeight: '800' }}>{FUND_NAME}</ThemedText>
      </View>
      <ThemedText style={{ fontSize: 14, fontWeight: '700' }}>{title}</ThemedText>
      {subtitle ? <HeaderFacts text={subtitle} /> : null}
      {facts && facts.length > 0 ? <ExportFacts facts={facts} /> : null}
      <ThemedText type="small" themeColor="textSecondary">
        تاریخ گزارش: {formatJalaliLong(todayISO())}
      </ThemedText>
      <View style={{ alignSelf: 'stretch', gap: 3, marginTop: 4 }}>
        <View style={{ height: 3, backgroundColor: '#0F766E', borderRadius: 2 }} />
        <View style={{ height: 1.5, backgroundColor: '#C9A227' }} />
      </View>
    </View>
  );
}

/**
 * جدولِ مرتبِ خلاصه — «شرح | مبلغ» — برای همهٔ خروجی‌های PDF/ارسالی.
 * هر ردیف با راه راه (zebra) و حاشیهٔ جدا؛ سطرِ پررنگ برای جمع‌ها.
 */
export function SummaryTable({
  rows,
  headers = ['شرح', 'مبلغ'],
  widths = [3, 2],
}: {
  rows: { label: ReactNode; value: ReactNode; strong?: boolean; tone?: string }[];
  headers?: string[];
  widths?: number[];
}) {
  return (
    <View>
      <TableHead cells={headers} widths={widths} />
      {rows.map((r, i) => (
        <ZebraRow key={`sum${i}`} index={i}>
          <View style={{ flex: widths[0] }}>
            <ThemedText type={r.strong ? 'smallBold' : 'small'}>{r.label}</ThemedText>
          </View>
          <View style={{ flex: widths[1] }}>
            <ThemedText type={r.strong ? 'smallBold' : 'small'} style={r.tone ? { color: r.tone } : undefined}>
              {r.value}
            </ThemedText>
          </View>
        </ZebraRow>
      ))}
    </View>
  );
}

export const exportAreaStyle = StyleSheet.create({
  // ناحیهٔ خروجی بیرون از دید کاربر رندر می‌شود ولی در PDF ثبت می‌شود.
  area: {
    position: 'absolute',
    top: 0,
    left: -10000,
    width: 900,
    backgroundColor: '#ffffff',
    padding: Spacing.four,
    gap: Spacing.two,
  },
});

const styles = StyleSheet.create({
  previewContainer: { flex: 1 },
  previewHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  letterheadLogo: { width: 48, height: 48, borderRadius: 10 },
});

/**
 * دکمهٔ «ارسال به بله» — کنار هر خروجی PDF (فقط حسابدار/مدیر).
 * PDF همان ناحیهٔ خروجی را می‌سازد و به کانال بلهٔ صندوق می‌فرستد.
 */
export function SendPdfButton({
  captureRef,
  filename,
  caption,
  label = 'ارسال',
  guardMessage,
}: {
  captureRef: RefObject<ViewElement | null>;
  filename: string;
  caption?: string;
  label?: string;
  /** اگر پر شود، به‌جای ارسال خروجی خالی، همین پیام نشان داده می‌شود */
  guardMessage?: string;
}) {
  const { data } = useApp();
  const { user } = useAuth();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);

  if (user?.role !== 'accountant') return null;

  const handleSend = async () => {
    if (guardMessage) {
      alertDialog('ارسال به بله', guardMessage);
      return;
    }
    const target = { token: data.settings.baleBotToken, channelId: data.settings.baleChannelId };
    if (!baleConfigured(target)) {
      alertDialog('ارسال به بله', 'ابتدا در «تنظیمات» توکن ربات و شناسهٔ کانال بله را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const pdf = await exportElementToPdf(captureRef.current, filename);
      const blob = await (await fetch(pdf.url)).blob();
      const result = await sendBaleDocument(target, {
        blob,
        filename,
        caption: caption ?? `${FUND_NAME} — ${filename}`,
      });
      const outcome = baleSendOutcome(result);
      alertDialog(outcome.title, outcome.message);
    } catch {
      alertDialog('خطا', 'ساخت یا ارسال خروجی ممکن نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`ارسال به بله: ${filename}`}
      onPress={handleSend}
      disabled={busy}
        style={({ pressed }) => [
          {
            flexDirection: 'row-reverse',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: Spacing.two,
            paddingVertical: Spacing.two,
            borderRadius: 10,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
            backgroundColor: theme.backgroundElement,
            opacity: busy ? 0.5 : pressed ? 0.7 : 1,
          },
        ]}>
      <ThemedText style={{ fontSize: 15 }} themeColor="textSecondary">
        {busy ? '⏳' : '📤'}
      </ThemedText>
      {/* برچسب متنی — با چند دکمهٔ ارسال کنار هم، آیکنِ خالی قابل تشخیص نیست */}
      <ThemedText style={{ fontSize: 13 }} themeColor="textSecondary">
        {label}
      </ThemedText>
    </Pressable>
  );
}
