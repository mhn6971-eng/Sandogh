/**
 * صفحهٔ عمومی «لینک پرداخت کارت‌به‌کارت» — بدون ورود باز می‌شود.
 *
 * عضو با باز کردن لینک می‌بیند: نام و کد عضو · ماه · مبلغ دقیق · شماره کارت و
 * شماره حساب صندوق (با دکمهٔ «کپی»)؛ بعد خودش پرداخت می‌کند و مثل الان رسید را
 * در «واریز ماهانه ← ثبت واریز» آپلود می‌کند.
 *
 * آزمایشی (دستور حسابدار): فقط برای عضو N017 — پارامترها: ?u=N017&y=1405&m=9
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { isPayLinkEnabled } from '@/shared/utils/pay-link';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

export default function PayLinkScreen() {
  const { data, syncData, hydrated } = useApp();
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ u?: string; y?: string; m?: string }>();

  const username = typeof params.u === 'string' ? params.u : '';
  const allowed = isPayLinkEnabled(username);

  const member = allowed ? data.members.find((m) => m.username === username) ?? null : null;

  // دستگاهِ تازه (بدون ورود) ممکن است دادهٔ محلی نداشته باشد — یک‌بار از سرور می‌گیریم
  const [syncTried, setSyncTried] = useState(false);
  const syncRef = useRef(syncData);
  useEffect(() => {
    syncRef.current = syncData;
  });
  useEffect(() => {
    if (!hydrated || member || syncTried || !allowed) return;
    let cancelled = false;
    // حداکثر ۶ ثانیه صبر — اگر اینترنت قطع بود، با پیام «پیدا نشد» ادامه می‌دهیم
    const timeout = setTimeout(() => {
      if (!cancelled) setSyncTried(true);
    }, 6000);
    void (async () => {
      try {
        await syncRef.current();
      } catch {
        // آفلاین — با دادهٔ محلی ادامه می‌دهیم
      }
      clearTimeout(timeout);
      if (!cancelled) setSyncTried(true);
    })();
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [hydrated, member, syncTried, allowed]);

  const [copied, setCopied] = useState<'card' | 'account' | null>(null);
  const copy = async (text: string, which: 'card' | 'account') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // مرورگر اجازهٔ کپی خودکار نداد — متن را می‌توان دستی انتخاب کرد
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // ماه از پارامتر لینک؛ نبود/خرابی = ماه جاری
  const now = isoToJalali(todayISO());
  const year = Number(params.y) || now.jy;
  const month = Number(params.m) || now.jm;
  const monthLabel = `${JALALI_MONTHS[(month - 1 + 12) % 12] ?? ''} ${toFaDigits(year)}`;

  const cardNumber = data.settings.bankCardNumber?.trim() ?? '';
  const accountNumber = data.settings.bankAccountNumber?.trim() ?? '';

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="title" style={{ textAlign: 'center', fontSize: 24, lineHeight: 34 }}>
          {data.settings.fundName || 'صندوق قرض‌الحسنه'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center' }}>
          پرداخت کارت به کارت — بدون نیاز به ورود به برنامه
        </ThemedText>

        {!allowed ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>این لینک فعال نیست</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              لینک پرداخت فعلاً به‌صورت آزمایشی فقط برای یک عضو فعال است. اگر عضو صندوق هستید، مثل همیشه از داخل برنامه
              واریز خود را ثبت کنید.
            </ThemedText>
            <AppButton label="بازگشت به برنامه" variant="secondary" onPress={goBack} />
          </Card>
        ) : !member ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>{syncTried ? 'عضو پیدا نشد' : '⏳ دریافت اطلاعات…'}</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              {syncTried
                ? 'اطلاعات عضو دریافت نشد؛ چند لحظه بعد دوباره این لینک را باز کنید یا از داخل برنامه واریز را ثبت کنید.'
                : 'لطفاً چند لحظه صبر کنید…'}
            </ThemedText>
            <AppButton label="بازگشت به برنامه" variant="secondary" onPress={goBack} />
          </Card>
        ) : (
          <>
            {/* مشخصات پرداخت */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>اطلاعات واریز</SectionTitle>
              <Row label="نام عضو" value={member.fullName} />
              <Row label="کد عضو" value={toFaDigits(member.code)} />
              <Row label="ماه" value={monthLabel} />
              <View style={{ alignItems: 'flex-end', gap: 2, marginTop: Spacing.one }}>
                <ThemedText type="small" themeColor="textSecondary">
                  مبلغ دقیق
                </ThemedText>
                <ThemedText style={{ fontSize: 30, fontWeight: '800' }}>
                  {`${formatNumber(Math.round((member.shares * data.settings.monthlyRatePerShare) / 10))} تومان`}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ opacity: 0.6 }}>
                  {`${formatNumber(member.shares * data.settings.monthlyRatePerShare)} ریال`}
                </ThemedText>
              </View>
            </Card>

            {/* شماره‌های بانکی با کپی */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>شماره‌های صندوق</SectionTitle>
              {cardNumber ? (
                <CopyRow
                  label="شماره کارت"
                  value={cardNumber}
                  copied={copied === 'card'}
                  onCopy={() => void copy(cardNumber, 'card')}
                  theme={theme}
                />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  شماره کارت صندوق هنوز ثبت نشده است.
                </ThemedText>
              )}
              {accountNumber ? (
                <CopyRow
                  label="شماره حساب"
                  value={accountNumber}
                  copied={copied === 'account'}
                  onCopy={() => void copy(accountNumber, 'account')}
                  theme={theme}
                />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  شماره حساب صندوق هنوز ثبت نشده است.
                </ThemedText>
              )}
            </Card>

            {/* مراحل */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>بعد از پرداخت</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                {`۱) مبلغ ${formatNumber(Math.round((member.shares * data.settings.monthlyRatePerShare) / 10))} تومان را به شماره کارت بالا واریز کنید.`}
                {'\n'}۲) به برنامهٔ صندوق برگردید و در «واریز ماهانه»، همین ماه را با مبلغ واریزی ثبت و عکس رسید را آپلود
                کنید.
                {'\n'}۳) حسابدار رسید را بررسی و تأیید می‌کند.
              </ThemedText>
            </Card>

            <AppButton label="بازگشت به برنامه" variant="secondary" onPress={goBack} />
            <ThemedText type="small" themeColor="textSecondary" style={{ textAlign: 'center', opacity: 0.6 }}>
              این لینک را می‌توانید کپی کنید و بعداً هم باز کنید.
            </ThemedText>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.copyRow, { borderBottomColor: theme.border }]}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="smallBold">{value}</ThemedText>
    </View>
  );
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
  theme,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <View style={[styles.copyRow, { borderBottomColor: theme.border }]}>
      <View style={{ gap: 2, flex: 1 }}>
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
        <ThemedText type="smallBold" style={{ fontSize: 17, letterSpacing: 1 }} selectable>
          {value}
        </ThemedText>
      </View>
      <AppButton label={copied ? '✓ کپی شد' : 'کپی'} variant={copied ? 'primary' : 'secondary'} onPress={onCopy} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 560,
    paddingBottom: Spacing.six,
  },
  copyRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
