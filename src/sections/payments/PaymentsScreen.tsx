/**
 * صفحهٔ «ثبت واریز ماهانه» — با کلیک روی نام هر عضو، پنل او باز می‌شود
 * و می‌توان اطلاعات واریز، تاریخ واریز و فیش را ثبت کرد.
 */

import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { Card, EmptyState, Pill, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { ExportHeader, PdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { StatusPill } from '@/shared/components/status-pill';
import { SyncButton } from '@/shared/components/sync-button';
import {
  ERA_START,
  compareYearMonth,
  dueOfMember,
  dueStatusFor,
  paidOfMember,
  pendingOfMember,
} from '@/shared/domain/calc';
import { useApp } from '@/shared/domain/store';
import { PAYMENT_METHODS, isAnnounced } from '@/shared/domain/types';
import { formatNumber, formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort, isoToJalali, todayISO } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

import { MemberPaymentPanel } from './MemberPaymentPanel';

export default function PaymentsScreen() {
  const { data } = useApp();
  const theme = useTheme();
  const exportRef = useExportRef();

  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const memberName = (id: string) => data.members.find((m) => m.id === id)?.fullName ?? '—';

  const members = useMemo(() => {
    const q = query.trim();
    return [...data.members]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter(
        (m) => !q || m.fullName.includes(q) || m.username.includes(q) || m.phone.includes(q) || m.code.toLowerCase().includes(q.toLowerCase()),
      );
  }, [data.members, query]);

  const allPayments = useMemo(
    () => [...data.payments].sort((a, b) => (a.year === b.year ? b.month - a.month : b.year - a.year)),
    [data.payments],
  );
  const grandConfirmed = allPayments.filter((p) => p.review === 'confirmed').reduce((s, p) => s + p.amount, 0);
  const grandPending = allPayments.filter((p) => p.review === 'pending').reduce((s, p) => s + p.amount, 0);

  // «ماه جاری» برای وضعیت رنگی هر عضو (حداقل: شروع دوره)
  const today = todayISO();
  const t = isoToJalali(today);
  let curYear = t.jy;
  let curMonth = t.jm;
  if (compareYearMonth(curYear, curMonth, ERA_START.year, ERA_START.month) < 0) {
    curYear = ERA_START.year;
    curMonth = ERA_START.month;
  }

  const statusOfMember = (id: string) => {
    const member = data.members.find((m) => m.id === id);
    return dueStatusFor({
      due: member ? dueOfMember(data.settings, member, curYear, curMonth) : 0,
      confirmedPaid: paidOfMember(data.payments, id, curYear, curMonth),
      pendingPaid: pendingOfMember(data.payments, id, curYear, curMonth),
      year: curYear,
      month: curMonth,
      today,
    });
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle">ثبت واریز ماهانه</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              روی نام هر عضو بزنید تا پنل واریزش باز شود
            </ThemedText>
          </View>
          <PdfButton captureRef={exportRef} filename="sandogh-payments.pdf" />
          <SyncButton />
        </View>

        <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی نام یا نام کاربری…" />

        {/* فهرست اعضا — بازشونده */}
        {members.length === 0 ? (
          <EmptyState title="عضوی پیدا نشد" message="عبارت دیگری جستجو کنید." />
        ) : (
          <View style={{ gap: Spacing.two }}>
            {members.map((m) => {
              const open = expandedId === m.id;
              const paidCount = data.payments.filter((p) => p.memberId === m.id).length;
              return (
                <Card key={m.id} style={{ padding: 0, overflow: 'hidden' }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    onPress={() => setExpandedId(open ? null : m.id)}
                    style={({ pressed }) => [
                      styles.memberRow,
                      { backgroundColor: open ? theme.backgroundSelected : 'transparent', opacity: pressed ? 0.8 : 1 },
                    ]}>
                    <ThemedText style={{ color: theme.primary, fontSize: 14 }}>{open ? '▲' : '▼'}</ThemedText>
                    <View style={{ flex: 1, gap: 2 }}>
                      <ThemedText type="smallBold">{m.fullName}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {m.username ? `${m.username} · ` : ''}
                        {formatNumber(m.shares)} سهم · {formatNumber(paidCount)} واریز ثبت‌شده
                      </ThemedText>
                    </View>
                    <StatusPill status={statusOfMember(m.id)} />
                    <Pill label={open ? 'بستن' : 'ثبت واریز'} tone={open ? 'neutral' : 'primary'} />
                  </Pressable>
                  {open ? (
                    <View style={{ padding: Spacing.three, paddingTop: 0 }}>
                      <MemberPaymentPanel member={m} />
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          جمع تأییدشده (روی موجودی صندوق): {formatRial(grandConfirmed)} · در انتظار تأیید: {formatRial(grandPending)} ·{' '}
          {formatNumber(allPayments.length)} رکورد
        </ThemedText>

        {/* ناحیهٔ خروجی PDF (بیرون از دید) */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader
            title="فهرست واریزهای ماهانه"
            subtitle={`جمع تأییدشده: ${formatRial(grandConfirmed)} · در انتظار تأیید: ${formatRial(grandPending)} · ${formatNumber(allPayments.length)} رکورد`}
          />
          <TableHead cells={['عضو', 'ماه', 'مبلغ', 'تاریخ واریز', 'روش', 'شماره پیگیری', 'سند', 'تأیید']} widths={[1.8, 1.2, 1.6, 1.3, 0.9, 1.3, 1, 1.1]} />
          {allPayments.map((p, i) => (
            <ZebraRow key={`x${p.id}`} index={i}>
              <View style={{ flex: 1.8 }}>
                <ThemedText type="smallBold">{memberName(p.memberId)}</ThemedText>
              </View>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="small">
                  {JALALI_MONTHS[p.month - 1]} {toFaDigits(p.year)}
                </ThemedText>
              </View>
              <View style={{ flex: 1.6 }}>
                <ThemedText type="small">{formatRial(p.amount)}</ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{p.depositDate ? formatJalaliShort(p.depositDate) : '—'}</ThemedText>
              </View>
              <View style={{ flex: 0.9 }}>
                <ThemedText type="small">{p.method ? PAYMENT_METHODS.find((m) => m.key === p.method)?.label : '—'}</ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{p.trackingNumber ?? '—'}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText type="small">{isAnnounced(p) ? 'اعلامی' : 'دارای سند'}</ThemedText>
              </View>
              <View style={{ flex: 1.1 }}>
                <ThemedText type="small">
                  {p.review === 'confirmed' ? 'تأیید شد' : p.review === 'pending' ? 'در حال بررسی' : 'برگشت خورد'}
                </ThemedText>
              </View>
            </ZebraRow>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  memberRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
});
