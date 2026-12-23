/**
 * «معوق‌ها» — جدا از فهرست وام‌ها: نام، شمارهٔ وام و قسط، سررسید و مانده؛ چاپ جدا و ارسال به کانال معوقات.
 * همین جدول در چاپ وام‌ها هم به‌عنوان بخش جدا می‌آید.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, SectionTitle, TableHead, ZebraRow } from '@/shared/components/ui';
import { useAuth } from '@/shared/domain/auth';
import type { OverdueRow } from '@/shared/domain/calc';
import { overdueSendWindow } from '@/shared/domain/daily-report';
import { useApp } from '@/shared/domain/store';
import { baleConfigured, baleSendOutcome } from '@/shared/utils/bale';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatNumber, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort, JALALI_MONTHS, type ISODate, type JalaliDate } from '@/shared/utils/jalali';
import { sendOverdueReport } from '@/shared/utils/overdue-send';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const dueLabel = (d: JalaliDate | null) => (d ? `${toFaDigits(d.jd)} ${JALALI_MONTHS[d.jm - 1]} ${toFaDigits(d.jy)}` : '—');
const sumOf = (rows: OverdueRow[]) => rows.reduce((s, r) => s + r.installment.remaining, 0);

const WIDTHS = [0.6, 2.6, 1.2, 0.8, 1.7, 1.1, 1.7];

/** جدول چاپی معوق‌ها؛ در خروجی «معوق‌ها» و در بخش جدای خروجی وام‌ها یکی است */
export function OverdueTable({ rows }: { rows: OverdueRow[] }) {
  return (
    <View>
      <TableHead cells={['ردیف', 'نام وام‌گیرنده', 'شماره وام', 'قسط', 'سررسید', 'روز تأخیر', 'مانده (ریال)']} widths={WIDTHS} />
      {rows.map(({ loan, installment, daysLate }, i) => (
        <ZebraRow key={`${loan.id}-${installment.n}`} index={i}>
          {[toFaDigits(i + 1), loan.borrowerName, loan.id, toFaDigits(installment.n), dueLabel(installment.due), toFaDigits(daysLate), formatNumber(installment.remaining)].map((cell, c) => (
            <View key={c} style={{ flex: WIDTHS[c] }}>
              <ThemedText type="small">{cell}</ThemedText>
            </View>
          ))}
        </ZebraRow>
      ))}
      <ZebraRow index={rows.length}>
        <View style={{ flex: WIDTHS.slice(0, 6).reduce((s, w) => s + w, 0) }}>
          <ThemedText type="smallBold">جمع معوق ({toFaDigits(rows.length)} قسط)</ThemedText>
        </View>
        <View style={{ flex: WIDTHS[6] }}>
          <ThemedText type="smallBold">{formatNumber(sumOf(rows))}</ThemedText>
        </View>
      </ZebraRow>
    </View>
  );
}

export function OverdueSection({ rows, today }: { rows: OverdueRow[]; today: ISODate }) {
  const { data, updateSettings } = useApp();
  const { user } = useAuth();
  const theme = useTheme();
  const exportRef = useExportRef();
  const [sending, setSending] = useState(false);
  const total = sumOf(rows);

  const sendMessage = () => {
    const target = { token: data.settings.baleBotToken, channelId: data.settings.baleOverdueChannel ?? '' };
    if (!baleConfigured(target)) {
      alertDialog('ارسال به بله', 'ابتدا در «تنظیمات» توکن ربات و شناسهٔ کانال معوقات را وارد کنید.');
      return;
    }
    confirmDialog('ارسال پیام معوقات', 'فهرست قسط‌های معوق و کسری واریز اعضا الان به کانال معوقات فرستاده شود؟', () => {
      void (async () => {
        setSending(true);
        try {
          const result = await sendOverdueReport(data, target, today);
          // ارسال دستی، نوبت همین دورهٔ ده‌روزه حساب می‌شود تا پیام خودکار تکراری نرود
          if (result.ok || result.uncertain) updateSettings({ overdueReportSentDay: overdueSendWindow(today) });
          const outcome = baleSendOutcome(result);
          alertDialog(outcome.title, outcome.message);
        } finally {
          setSending(false);
        }
      })();
    });
  };

  return (
    <Card style={{ gap: Spacing.two, borderWidth: 1, borderColor: rows.length > 0 ? theme.danger : theme.border }}>
      <SectionTitle>معوق‌ها</SectionTitle>
      {rows.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          قسط معوقی نیست.
        </ThemedText>
      ) : (
        <>
          {rows.map(({ loan, installment }) => (
            <View key={`${loan.id}-${installment.n}`} style={styles.row}>
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">{loan.borrowerName}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {loan.id} · قسط {toFaDigits(installment.n)} · سررسید {dueLabel(installment.due)}
                </ThemedText>
              </View>
              <ThemedText type="smallBold" style={{ color: theme.danger }}>
                <Money value={installment.remaining} />
              </ThemedText>
            </View>
          ))}
          <View style={styles.row}>
            <ThemedText type="smallBold" style={{ flex: 1 }}>
              جمع {toFaDigits(rows.length)} قسط
            </ThemedText>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              <Money value={total} />
            </ThemedText>
          </View>
        </>
      )}
      <View style={styles.actions}>
        {rows.length > 0 ? (
          <>
            <PdfButton captureRef={exportRef} label="چاپ معوق‌ها" filename="sandogh-overdue.pdf" />
            <SendPdfButton captureRef={exportRef} channel="overdue" label="ارسال PDF به کانال معوقات" filename="sandogh-overdue.pdf" caption={`صندوق شب‌زنده‌داران — اقساط معوق تا ${formatJalaliShort(today)}`} />
          </>
        ) : null}
        {user?.role === 'accountant' ? (
          <AppButton label={sending ? 'در حال ارسال…' : 'ارسال پیام معوقات'} variant="secondary" disabled={sending} onPress={sendMessage} />
        ) : null}
      </View>

      <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
        <ExportHeader title={`اقساط معوق وام‌ها — تا ${formatJalaliShort(today)}`} facts={[{ label: `جمع معوق (${toFaDigits(rows.length)} قسط)`, value: total, wide: true }]} />
        <OverdueTable rows={rows} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
