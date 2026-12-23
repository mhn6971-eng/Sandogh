/**
 * صفحهٔ «تراکنش‌های صندوق» — ردیف‌های ماهانهٔ موجودی صندوق (واریز، سود، هزینه، بانک) و خروجی اکسل.
 * از منوی پایین حسابدار باز می‌شود.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, SectionTitle } from '@/shared/components/ui';
import { ExportHeader, PdfButton, SendPdfButton, SummaryTable, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { MonthYearPicker } from '@/shared/components/month-year-picker';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { fundLedger, groupLedgerByMonth, type FundLedgerReport } from '@/shared/domain/ledger';
import { useApp } from '@/shared/domain/store';
import { downloadExcel } from '@/shared/utils/excel';
import { useTheme } from '@/theme/use-theme';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, isoToJalali, todayISO } from '@/shared/utils/jalali';

function InfoRow({ label, value, strong, tone }: { label: string; value: ReactNode; strong?: boolean; tone?: string }) {
  return (
    <View style={styles.infoRow}>
      <ThemedText type={strong ? 'smallBold' : 'small'} themeColor={strong ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={tone ? { color: tone } : undefined}>
        {value}
      </ThemedText>
    </View>
  );
}

export default function FundTransactionsScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const todayStr = todayISO();
  const exportRef = useExportRef();

  const fundTx: FundLedgerReport = useMemo(() => fundLedger(data, todayStr), [data, todayStr]);
  // انتخاب ماه تراکنش‌ها: null = همهٔ ماه‌ها؛ در غیر این صورت فقط همان ماه
  const fundTxGroups = useMemo(() => groupLedgerByMonth(fundTx.rows), [fundTx]);
  // ماه انتخابی کارت تراکنش‌ها (پیش‌فرض: ماه جاری)
  const [txYear, setTxYear] = useState<number>(() => isoToJalali(todayStr).jy);
  const [txMonth, setTxMonth] = useState<number>(() => isoToJalali(todayStr).jm);
  const ymIndex = (y: number, m: number) => y * 12 + m;
  const selRows = useMemo(() => fundTx.rows.filter((r) => r.year === txYear && r.month === txMonth), [fundTx, txYear, txMonth]);
  const selSummary = useMemo(() => {
    const target = ymIndex(txYear, txMonth);
    const start = fundTx.rows.filter((r) => ymIndex(r.year, r.month) < target).reduce((s2, r) => s2 + r.balanceDelta, 0);
    const sumOf = (kind: string, pick: (r: (typeof selRows)[number]) => number) =>
      selRows.filter((r) => r.kind === kind).reduce((s2, r) => s2 + pick(r), 0);
    const delta = selRows.reduce((s2, r) => s2 + r.balanceDelta, 0);
    return {
      start,
      deposits: sumOf('deposit', (r) => r.amount),
      profit: sumOf('installment_profit', (r) => r.balanceDelta),
      expenses: sumOf('expense', (r) => r.amount),
      bankPaid: sumOf('bank_installment', (r) => r.amount),
      end: start + delta,
    };
  }, [fundTx, selRows, txYear, txMonth]);

  const monthLabel = `${JALALI_MONTHS[txMonth - 1]} ${toFaDigits(txYear)}`;
  const filename = `sandogh-transactions-${txYear}-${String(txMonth).padStart(2, '0')}.pdf`;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="تراکنش‌های صندوق">
          <PdfButton captureRef={exportRef} label="چاپ / PDF" filename={filename} />
          <SendPdfButton captureRef={exportRef} filename={filename} caption={`صندوق شب‌زنده‌داران — تراکنش‌های ${monthLabel}`} />
        </ScreenHeader>
        <Card style={{ gap: Spacing.two }}>
          <MonthYearPicker
            year={txYear}
            month={txMonth}
            onChange={(y, m) => {
              setTxYear(y);
              setTxMonth(m);
            }}
          />
          <InfoRow label="سرمایه و سود وصول‌شده — ابتدای ماه" value=<Money value={selSummary.start} /> />
          <InfoRow label="واریز تأییدشده" value=<Money value={selSummary.deposits} /> />
          <InfoRow label="سود اقساط وصول‌شده" value=<Money value={selSummary.profit} /> />
          <InfoRow label="هزینه‌ها" value=<Money value={selSummary.expenses} /> tone={theme.danger} />
          {selSummary.bankPaid > 0 ? <InfoRow label="اقساط بانک پرداخت‌شده" value=<Money value={selSummary.bankPaid} /> tone={theme.danger} /> : null}
          <InfoRow label="سرمایه و سود وصول‌شده — پایان ماه" value=<Money value={selSummary.end} /> strong tone={theme.primary} />
          <SectionTitle>ردیف‌های {JALALI_MONTHS[txMonth - 1]} {toFaDigits(txYear)}</SectionTitle>
          {selRows.length === 0 ? (
            <ThemedText type="small" themeColor="textSecondary">تراکنشی برای این ماه ثبت نشده است.</ThemedText>
          ) : (
            selRows.map((r, i) => (
              <View key={`sr${i}`} style={styles.ledgerRow}>
                <ThemedText type="small" style={{ width: '62%' }}>
                  {r.label}
                </ThemedText>
                <ThemedText
                  type="smallBold"
                  style={{ width: '38%', textAlign: 'left', color: r.balanceDelta > 0 ? theme.primary : r.balanceDelta < 0 ? theme.danger : theme.textSecondary }}>
                  {r.balanceDelta === 0 ? '—' : `${r.balanceDelta > 0 ? '+' : '−'} ${formatRial(Math.abs(r.balanceDelta))}`}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%' }}>
                  {r.dateLabel} · جمع بعد از ردیف: {formatRial(r.balanceAfter)}
                </ThemedText>
              </View>
            ))
          )}
          <ThemedText type="small" themeColor="textSecondary">
            این دفتر جمع سرمایهٔ اعضا و سود اقساط وصول‌شده را نشان می‌دهد؛ پول داخل بانک یا دارایی محاسباتی نیست (آن‌ها در «موجودی» هستند).
          </ThemedText>
          <InfoRow label="سرمایه و سود وصول‌شده (تا امروز)" value=<Money value={fundTx.balance} /> strong tone={theme.primary} />
          <AppButton label="📖 همهٔ تراکنش‌ها (همهٔ ماه‌ها)" variant="secondary" onPress={() => setLedgerOpen(true)} />
          <AppButton
            label="📊 خروجی اکسل تراکنش‌ها"
            variant="ghost"
            onPress={() =>
              downloadExcel('sandogh-fund-ledger', [
                {
                  title: 'تراکنش‌های موجودی کل صندوق',
                  headers: ['تاریخ', 'شرح', 'مبلغ (ریال)', 'اثر در موجودی (ریال)', 'مانده (ریال)', 'وضعیت'],
                  rows: fundTx.rows.map((r) => [r.dateLabel, r.label, String(r.amount), String(r.balanceDelta), String(r.balanceAfter), r.status]),
                },
              ])
            }
          />
        </Card>

        {/* ناحیهٔ خروجی PDF — ماه انتخابی */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader
            title={`تراکنش‌های صندوق — ${monthLabel}`}
            facts={[
              { label: 'سرمایه و سود وصول‌شده — ابتدای ماه', value: selSummary.start },
              { label: 'سرمایه و سود وصول‌شده — پایان ماه', value: selSummary.end },
              { label: 'واریز تأییدشده', value: selSummary.deposits },
              { label: 'سود اقساط وصول‌شده', value: selSummary.profit },
              { label: 'هزینه‌ها', value: selSummary.expenses },
              ...(selSummary.bankPaid > 0 ? [{ label: 'اقساط بانک پرداخت‌شده', value: selSummary.bankPaid }] : []),
            ]}
          />
          <SummaryTable
            headers={['شرح', 'اثر (ریال)']}
            rows={
              selRows.length > 0
                ? selRows.map((r) => ({
                    label: `${r.dateLabel} — ${r.label}`,
                    value: r.balanceDelta === 0 ? '—' : `${r.balanceDelta > 0 ? '+' : '−'} ${formatNumber(Math.abs(r.balanceDelta))}`,
                  }))
                : [{ label: 'تراکنشی برای این ماه ثبت نشده است.', value: '—' }]
            }
          />
        </View>
      </ScrollView>
      <Modal visible={ledgerOpen} animationType="slide" onRequestClose={() => setLedgerOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <ThemedText type="subtitle">تراکنش‌های موجودی کل</ThemedText>
            <AppButton label="بستن" variant="ghost" onPress={() => setLedgerOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.one }}>
            {fundTxGroups.map((g) => {
              const delta = g.rows.reduce((s, r) => s + r.balanceDelta, 0);
              return (
                <View key={`m-${g.year}-${g.month}`}>
                  <View style={[styles.ledgerMonth, { backgroundColor: theme.backgroundSelected }]}>
                    <ThemedText type="smallBold" style={{ width: '100%' }}>
                      {JALALI_MONTHS[g.month - 1]} {toFaDigits(g.year)} — {toFaDigits(g.rows.length)} ردیف · خالص:{' '}
                      {delta >= 0 ? '+' : '−'} {formatRial(Math.abs(delta))} · ماندهٔ پایان ماه: {formatRial(g.rows[g.rows.length - 1].balanceAfter)}
                    </ThemedText>
                  </View>
                  {g.rows.map((r, i) => (
                    <View key={`${r.dateLabel}-${r.kind}-${i}`} style={styles.ledgerRow}>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '22%' }}>
                        {r.dateLabel}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '48%' }}>
                        {r.label}
                      </ThemedText>
                      <ThemedText type="small" style={{ width: '26%', textAlign: 'left', color: r.balanceDelta > 0 ? theme.primary : r.balanceDelta < 0 ? theme.danger : theme.textSecondary }}>
                        {r.balanceDelta !== 0 ? `${r.balanceDelta > 0 ? '+' : '−'} ` : ''}
                        {formatRial(r.amount)}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textSecondary" style={{ width: '100%', textAlign: 'left' }}>
                        مانده: {formatRial(r.balanceAfter)} — {r.status}
                      </ThemedText>
                    </View>
                  ))}
                </View>
              );
            })}
            <View style={{ marginTop: Spacing.two, gap: Spacing.one }}>
              <InfoRow label="ماندهٔ اولیه (پایهٔ اعضا)" value=<Money value={fundTx.totals.opening} /> />
              <InfoRow label="واریزهای تأییدشده" value=<Money value={fundTx.totals.deposits} /> />
              <InfoRow label="سودِ اقساط وصول‌شده" value=<Money value={fundTx.totals.profitCollected} /> />
              <InfoRow label="هزینه‌ها" value=<Money value={fundTx.totals.expenses} /> tone={theme.danger} />
              {fundTx.totals.bankPaid > 0 ? <InfoRow label="اقساط بانکِ پرداخت‌شده" value=<Money value={fundTx.totals.bankPaid} /> tone={theme.danger} /> : null}
              <InfoRow label="سرمایه و سود وصول‌شده" value=<Money value={fundTx.balance} /> strong tone={theme.primary} />
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.three,
    gap: Spacing.two,
  },
  ledgerMonth: {
    flexDirection: 'row',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: 8,
    marginTop: Spacing.two,
  },
  ledgerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(127,127,127,0.2)',
    alignItems: 'flex-start',
  },
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 4,
  },
});
