/**
 * «پیام‌ها» — دو بخش:
 * ۱) پیام‌های انتقاد/پیشنهاد کاربران به مدیر یا حسابدار (+ پاسخ)
 * ۲) «پیغام جدید» فیش‌های ارسالی اعضا (فقط حسابدار)
 */

import { useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { useApp } from '@/shared/domain/store';
import type { UserMessage } from '@/shared/domain/types';
import { alertDialog } from '@/shared/utils/dialog';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { JALALI_MONTHS, formatJalaliShort } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

function formatCreated(iso: string): string {
  try {
    const d = new Date(iso);
    return `${formatJalaliShort(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)} — ${toFaDigits(String(d.getHours()).padStart(2, '0'))}:${toFaDigits(String(d.getMinutes()).padStart(2, '0'))}`;
  } catch {
    return '';
  }
}

const KIND_LABEL: Record<UserMessage['kind'], string> = {
  complaint: 'انتقاد',
  suggestion: 'پیشنهاد',
  other: 'پیام عمومی',
};

function ReplyBox({ messageId }: { messageId: string }) {
  const { replyUserMessage } = useApp();
  const [text, setText] = useState('');
  return (
    <View style={{ gap: Spacing.one, marginTop: Spacing.one }}>
      <TextField label="پاسخ" value={text} onChangeText={setText} multiline placeholder="پاسخ شما برای کاربر…" />
      <AppButton
        label="ارسال پاسخ"
        variant="secondary"
        onPress={() => {
          if (!text.trim()) {
            alertDialog('خالی است', 'متن پاسخ را بنویسید.');
            return;
          }
          replyUserMessage(messageId, text.trim());
          setText('');
        }}
        style={{ alignSelf: 'flex-start', paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
      />
    </View>
  );
}

export default function MessagesScreen() {
  const { user } = useAuth();
  const { data, markNotificationsRead, addUserMessage, markMessageRead } = useApp();
  const theme = useTheme();

  const role = user?.role ?? 'member';
  const [to, setTo] = useState<'manager' | 'accountant'>('accountant');
  const [kind, setKind] = useState<UserMessage['kind']>('suggestion');
  const [body, setBody] = useState('');

  const received = data.messages.filter(
    (m) => role !== 'member' && m.to === (role === 'manager' ? 'manager' : 'accountant'),
  );
  const sent = data.messages.filter((m) => m.fromUsername === user?.username);

  const handleSend = () => {
    if (!body.trim()) {
      alertDialog('خالی است', 'متن پیام را بنویسید.');
      return;
    }
    addUserMessage({
      fromUsername: user?.username ?? '',
      fromRole: role,
      fromMemberId: user?.memberId ?? null,
      fromName: user?.memberId ? (data.members.find((m) => m.id === user.memberId)?.fullName ?? user?.username ?? '') : user?.username ?? '',
      to,
      kind,
      body: body.trim(),
    });
    setBody('');
    alertDialog('ارسال شد ✓', 'پیام شما برای گیرنده ثبت شد.');
  };

  const items = data.notifications;
  const unread = items.filter((n) => !n.read).length;

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="پیام‌ها" subtitle="انتقاد، پیشنهاد و پیام به مدیر/حسابدار">
          {role === 'accountant' && unread > 0 ? <AppButton label="خواندن همه" variant="secondary" onPress={markNotificationsRead} /> : null}
          <SyncButton />
        </ScreenHeader>

        {/* ارسال پیام جدید */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>ارسال پیام (انتقاد / پیشنهاد)</SectionTitle>
          {role === 'member' ? (
            <SelectField
              label="گیرنده"
              value={to}
              options={[
                { key: 'accountant', label: 'حسابدار' },
                { key: 'manager', label: 'مدیر' },
              ]}
              onSelect={(k) => setTo(k as 'manager' | 'accountant')}
            />
          ) : (
            <SelectField
              label="گیرنده"
              value={to}
              options={[{ key: 'accountant', label: 'حسابدار' }]}
              onSelect={(k) => setTo(k as 'manager' | 'accountant')}
            />
          )}
          <SelectField
            label="نوع پیام"
            value={kind}
            options={[
              { key: 'suggestion', label: 'پیشنهاد' },
              { key: 'complaint', label: 'انتقاد' },
              { key: 'other', label: 'پیام عمومی' },
            ]}
            onSelect={(k) => setKind(k as UserMessage['kind'])}
          />
          <TextField label="متن پیام" value={body} onChangeText={setBody} multiline placeholder="انتقاد یا پیشنهاد خود را بنویسید…" />
          <AppButton label="ارسال پیام" onPress={handleSend} style={{ alignSelf: 'flex-start' }} />
        </Card>

        {/* پیام‌های دریافتی — مدیر/حسابدار */}
        {role !== 'member' ? (
          <>
            <SectionTitle>پیام‌های دریافتی ({toFaDigits(received.length)})</SectionTitle>
            {received.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                پیام دریافتی ندارید.
              </ThemedText>
            ) : (
              received.map((m) => (
                <Card key={m.id} style={{ gap: Spacing.one }}>
                  <View style={styles.rowHeader}>
                    <ThemedText type="smallBold" style={{ flex: 1 }}>
                      {m.fromName} ({m.fromUsername})
                    </ThemedText>
                    <Pill label={KIND_LABEL[m.kind]} tone={m.kind === 'complaint' ? 'danger' : m.kind === 'suggestion' ? 'success' : 'neutral'} />
                    {!m.read ? <Pill label="جدید" tone="warning" /> : null}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatCreated(m.createdAt)}
                  </ThemedText>
                  <ThemedText type="small">{m.body}</ThemedText>
                  {m.reply ? (
                    <ThemedText type="small" themeColor="primary">
                      پاسخ شما: {m.reply}
                    </ThemedText>
                  ) : (
                    <ReplyBox messageId={m.id} />
                  )}
                  {!m.read ? (
                    <AppButton
                      label="خوانده شد"
                      variant="ghost"
                      onPress={() => markMessageRead(m.id)}
                      style={{ alignSelf: 'flex-start', paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
                    />
                  ) : null}
                </Card>
              ))
            )}
          </>
        ) : null}

        {/* پیام‌های ارسالی من + پاسخ‌ها */}
        <SectionTitle>پیام‌های ارسالی من ({toFaDigits(sent.length)})</SectionTitle>
        {sent.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            هنوز پیامی نفرستاده‌اید.
          </ThemedText>
        ) : (
          sent.map((m) => (
            <Card key={m.id} style={{ gap: Spacing.one }}>
              <View style={styles.rowHeader}>
                <ThemedText type="smallBold" style={{ flex: 1 }}>
                  به {m.to === 'accountant' ? 'حسابدار' : 'مدیر'} · {KIND_LABEL[m.kind]}
                </ThemedText>
                <Pill label={m.reply ? 'پاسخ داده شد' : 'ارسال‌شده'} tone={m.reply ? 'success' : 'neutral'} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {formatCreated(m.createdAt)}
              </ThemedText>
              <ThemedText type="small">{m.body}</ThemedText>
              {m.reply ? (
                <ThemedText type="small" themeColor="primary">
                  پاسخ: {m.reply}
                </ThemedText>
              ) : null}
            </Card>
          ))
        )}

        {/* فیش‌های ارسالی اعضا — فقط حسابدار */}
        {role === 'accountant' ? (
          <>
            <SectionTitle>فیش‌ها و توضیحات ارسالی اعضا</SectionTitle>
            {items.length === 0 ? (
              <EmptyState title="پیغامی نیست" message="وقتی عضوی فیش یا واریز با توضیحات بفرستد، اینجا نمایش داده می‌شود." />
            ) : (
              items.map((n) => (
                <Card key={n.id} style={{ gap: Spacing.one }}>
                  <View style={styles.rowHeader}>
                    <ThemedText type="smallBold" style={{ flex: 1 }}>
                      {n.memberName}
                    </ThemedText>
                    {!n.read ? <Pill label="جدید" tone="warning" /> : null}
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {formatCreated(n.createdAt)} ·{' '}
                    {n.month >= 1 && n.month <= 12 ? `${JALALI_MONTHS[n.month - 1]} ${toFaDigits(n.year)}` : 'ماه نامشخص'} · مبلغ:{' '}
                    {formatRial(n.amount)}
                  </ThemedText>
                  {n.notes ? <ThemedText type="small">{n.notes}</ThemedText> : null}
                  {n.receiptImage ? <Image source={{ uri: n.receiptImage }} style={styles.receipt} resizeMode="contain" /> : null}
                </Card>
              ))
            )}
          </>
        ) : null}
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
  receipt: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
});
