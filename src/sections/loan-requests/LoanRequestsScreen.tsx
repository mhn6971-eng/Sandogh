/**
 * «درخواست وام» — عضو درخواست می‌فرستد؛ مدیر/حسابدار تأیید یا با دلیل رد می‌کنند.
 * دلیل رد برای عضو نمایش داده می‌شود.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, Money, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import type { LoanRequest } from '@/shared/domain/types';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const STATUS_META: Record<LoanRequest['status'], { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  pending: { label: 'در انتظار بررسی', tone: 'warning' },
  approved: { label: 'تأیید شد', tone: 'success' },
  rejected: { label: 'رد شد', tone: 'danger' },
};

function formatCreated(iso: string): string {
  try {
    const d = new Date(iso);
    return formatJalaliShort(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  } catch {
    return '';
  }
}

function DecisionBox({ request }: { request: LoanRequest }) {
  const { decideLoanRequest } = useApp();
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  if (request.status !== 'pending') return null;

  return (
    <View style={{ gap: Spacing.one, marginTop: Spacing.one }}>
      {rejecting ? (
        <>
          <TextField label="دلیل رد (برای عضو نمایش داده می‌شود)" value={reason} onChangeText={setReason} multiline />
          <View style={styles.row}>
            <AppButton
              label="ثبت رد"
              variant="danger"
              onPress={() => {
                if (!reason.trim()) {
                  alertDialog('دلیل لازم است', 'برای رد درخواست، دلیل بنویسید تا برای عضو ارسال شود.');
                  return;
                }
                decideLoanRequest(request.id, 'rejected', reason.trim());
              }}
              style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
            />
            <AppButton label="انصراف" variant="ghost" onPress={() => setRejecting(false)} style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }} />
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <AppButton
            label="✓ تأیید"
            onPress={() =>
              confirmDialog('تأیید درخواست', `درخواست وام ${formatRial(request.amount)} (${request.memberName}) تأیید شود؟`, () =>
                decideLoanRequest(request.id, 'approved', null),
              )
            }
            style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
          />
          <AppButton
            label="رد با دلیل"
            variant="danger"
            onPress={() => setRejecting(true)}
            style={{ paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
          />
        </View>
      )}
    </View>
  );
}

export default function LoanRequestsScreen() {
  const { user } = useAuth();
  const { data, addLoanRequest } = useApp();
  const theme = useTheme();

  const role = user?.role ?? 'member';
  const member = user?.memberId ? data.members.find((m) => m.id === user.memberId) : null;

  const [amountText, setAmountText] = useState('');
  const [installmentsText, setInstallmentsText] = useState('');
  const [purpose, setPurpose] = useState('');

  const list = role === 'member' ? data.loanRequests.filter((r) => r.memberId === user?.memberId) : data.loanRequests;
  const pendingCount = data.loanRequests.filter((r) => r.status === 'pending').length;

  const handleSubmit = () => {
    const amount = parseAmount(normalizeDigits(amountText));
    const installments = parsePositiveInt(normalizeDigits(installmentsText));
    if (!member) return;
    if (amount === null || amount <= 0 || installments === null || installments <= 0) {
      alertDialog('مقدار نامعتبر', 'مبلغ و تعداد اقساط را درست وارد کنید.');
      return;
    }
    addLoanRequest({ memberId: member.id, memberName: member.fullName, amount, installments, purpose: purpose.trim() });
    setAmountText('');
    setInstallmentsText('');
    setPurpose('');
    alertDialog('ارسال شد ✓', 'درخواست وام شما ثبت شد و در انتظار بررسی است.');
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader
          title={role === 'member' ? 'درخواست وام' : 'درخواست‌های وام'}
          subtitle={
            role === 'member'
              ? 'درخواست خود را بفرستید — نتیجه (تأیید یا دلیل رد) همین‌جا نمایش داده می‌شود'
              : `${toFaDigits(pendingCount)} درخواست در انتظار بررسی`
          }
        >
          <SyncButton />
        </ScreenHeader>

        {role === 'member' ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ثبت درخواست جدید</SectionTitle>
            <TextField
              label="مبلغ درخواستی (ریال)"
              value={amountText ? toFaDigits(normalizeDigits(amountText)) : ''}
              onChangeText={setAmountText}
              keyboardType="number-pad"
            />
            <TextField label="تعداد اقساط پیشنهادی" value={installmentsText} onChangeText={setInstallmentsText} keyboardType="number-pad" />
            <TextField label="توضیحات / دلیل درخواست" value={purpose} onChangeText={setPurpose} multiline placeholder="مثلاً: هزینهٔ درمان، تعمیر خانه…" />
            <AppButton label="ارسال درخواست" onPress={handleSubmit} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : null}

        <SectionTitle>{role === 'member' ? 'درخواست‌های من' : 'همهٔ درخواست‌ها'}</SectionTitle>
        {list.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            درخواستی ثبت نشده است.
          </ThemedText>
        ) : (
          list.map((r) => (
            <Card key={r.id} style={{ gap: Spacing.one }}>
              <View style={styles.rowHeader}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  {r.memberName} — <Money value={r.amount} />
                </ThemedText>
                <Pill label={STATUS_META[r.status].label} tone={STATUS_META[r.status].tone} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {toFaDigits(r.installments)} قسط پیشنهادی · {formatCreated(r.createdAt)}
              </ThemedText>
              {r.purpose ? <ThemedText type="small">توضیحات: {r.purpose}</ThemedText> : null}
              {r.status === 'rejected' && r.reason ? (
                <ThemedText type="smallBold" style={{ color: theme.danger }}>
                  دلیل رد: {r.reason}
                </ThemedText>
              ) : null}
              {role !== 'member' ? <DecisionBox request={r} /> : null}
            </Card>
          ))
        )}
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
    paddingBottom: Spacing.six,
  },
  rowHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.one,
    flexWrap: 'wrap',
  },
  row: { flexDirection: 'row-reverse', gap: Spacing.one, flexWrap: 'wrap' },
});
