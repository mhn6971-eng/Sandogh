/**
 * «پیام‌ها» — دو بخش:
 * ۱) پیام‌های انتقاد/پیشنهاد کاربران به مدیر یا حسابدار (+ پاسخ)
 * ۲) «پیغام جدید» فیش‌های ارسالی اعضا (فقط حسابدار)
 */

import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { SelectField } from '@/shared/components/select-field';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Money, Pill, SectionTitle, TextField } from '@/shared/components/ui';
import { SyncButton } from '@/shared/components/sync-button';
import { useAuth } from '@/shared/domain/auth';
import { blockStandby, useApp } from '@/shared/domain/store';
import type { UserMessage } from '@/shared/domain/types';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { toFaDigits } from '@/shared/utils/format';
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
          if (blockStandby()) return;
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
  const { data, markNotificationsRead, addUserMessage, markMessageRead, deleteUserMessage } = useApp();
  const theme = useTheme();

  const role = user?.role ?? 'member';
  const [to, setTo] = useState<'manager' | 'accountant'>('accountant');
  const [kind, setKind] = useState<UserMessage['kind']>('suggestion');
  const [body, setBody] = useState('');
  /** ارسال پیام به اعضا توسط مدیر/حسابدار — 'all' = همگانی */
  const [memberTarget, setMemberTarget] = useState<string>('all');
  const [memberBody, setMemberBody] = useState('');

  const received = data.messages.filter((m) => {
    if (role === 'member') {
      return m.to === 'member' && (m.toMemberId === null || m.toMemberId === user?.memberId);
    }
    return m.to === (role === 'manager' ? 'manager' : 'accountant');
  });
  const sent = data.messages.filter((m) => m.fromUsername === user?.username);
  const isUnread = (m: UserMessage) => !m.readBy.includes('*') && !m.readBy.includes(user?.username ?? '');

  // «دیده‌شدن = خوانده‌شدن»: با باز شدن این صفحه، نشان «پیام جدید» خودکار پاک می‌شود
  useEffect(() => {
    if (!user) return;
    const markAll = () => {
      for (const m of received) {
        if (!m.readBy.includes('*') && !m.readBy.includes(user.username)) markMessageRead(m.id, user.username);
      }
      // فیش‌های «در انتظار بررسی» هم با دیده‌شدن خوانده می‌شوند تا نشان بالای برنامه پاک شود
      if (data.notifications.some((n) => !n.read)) markNotificationsRead();
    };
    // با باز شدن صفحه + حتی اگر کاربر زود خارج شود — نشان حتماً پاک می‌شود
    const timer = setTimeout(markAll, 200);
    return () => {
      clearTimeout(timer);
      markAll();
    };
  }, [received, user, data.notifications, markMessageRead, markNotificationsRead]);

  const handleSendToMembers = () => {
    if (!memberBody.trim()) {
      alertDialog('خالی است', 'متن پیام را بنویسید.');
      return;
    }
    if (blockStandby()) return;
    addUserMessage({
      fromUsername: user?.username ?? '',
      fromRole: role,
      fromMemberId: user?.memberId ?? null,
      fromName: role === 'accountant' ? 'حسابدار' : 'مدیر',
      to: 'member',
      toMemberId: memberTarget === 'all' ? null : memberTarget,
      kind: 'other',
      body: memberBody.trim(),
    });
    setMemberBody('');
    alertDialog('ارسال شد ✓', memberTarget === 'all' ? 'پیام برای همهٔ اعضا ارسال شد.' : 'پیام برای عضو ارسال شد.');
  };

  const handleSend = () => {
    if (!body.trim()) {
      alertDialog('خالی است', 'متن پیام را بنویسید.');
      return;
    }
    if (blockStandby()) return;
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
          {role !== 'member' && unread > 0 ? <AppButton label="خواندن همه" variant="secondary" onPress={markNotificationsRead} /> : null}
          <SyncButton />
        </ScreenHeader>

        {/* ارسال پیام به اعضا — مدیر/حسابدار */}
        {role !== 'member' ? (
          <Card style={{ gap: Spacing.two }}>
            <SectionTitle>ارسال پیام به اعضا</SectionTitle>
            <SelectField
              label="گیرنده"
              value={memberTarget}
              options={[
                { key: 'all', label: 'همهٔ اعضا (همگانی)' },
                ...[...data.members]
                  .sort((a, b) => a.code.localeCompare(b.code))
                  .map((m) => ({ key: m.id, label: `${m.code} — ${m.fullName}` })),
              ]}
              onSelect={setMemberTarget}
            />
            <TextField
              label="متن پیام"
              value={memberBody}
              onChangeText={setMemberBody}
              multiline
              placeholder="مثلاً: لطفاً اقساط ماه جاری را واریز نمایید — یا اطلاعیهٔ جلسهٔ صندوق…"
            />
            <AppButton label="ارسال به اعضا" onPress={handleSendToMembers} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : null}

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

        {/* پیام‌های دریافتی — پیام‌های مدیر/حسابدار برای اعضا + پیام‌های اعضا برای مدیر/حسابدار */}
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
                    از {m.fromName}
                  </ThemedText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="حذف پیام"
                    hitSlop={8}
                    onPress={() =>
                      confirmDialog('حذف پیام', 'این پیام حذف شود؟', () => deleteUserMessage(m.id))
                    }
                  >
                    <ThemedText type="smallBold" style={{ color: theme.danger }}>✕</ThemedText>
                  </Pressable>
                  {m.toMemberId === null && m.to === 'member' ? <Pill label="همگانی" tone="primary" /> : null}
                  {role !== 'member' ? (
                    <Pill label={KIND_LABEL[m.kind]} tone={m.kind === 'complaint' ? 'danger' : m.kind === 'suggestion' ? 'success' : 'neutral'} />
                  ) : null}
                  {isUnread(m) ? <Pill label="جدید" tone="warning" /> : null}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatCreated(m.createdAt)}
                </ThemedText>
                <ThemedText type="small">{m.body}</ThemedText>
                {m.reply ? (
                  <ThemedText type="small" themeColor="primary">
                    {role === 'member' ? 'پاسخ:' : 'پاسخ شما:'} {m.reply}
                  </ThemedText>
                ) : role !== 'member' ? (
                  <ReplyBox messageId={m.id} />
                ) : null}
                {isUnread(m) ? (
                  <AppButton
                    label="دیدم"
                    variant="ghost"
                    onPress={() => markMessageRead(m.id, user?.username ?? '')}
                    style={{ alignSelf: 'flex-start', paddingVertical: Spacing.one, paddingHorizontal: Spacing.three }}
                  />
                ) : null}
              </Card>
            ))
          )}
        </>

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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="حذف پیام"
                  hitSlop={8}
                  onPress={() =>
                    confirmDialog('حذف پیام', 'این پیام حذف شود؟', () => deleteUserMessage(m.id))
                  }
                >
                  <ThemedText type="smallBold" style={{ color: theme.danger }}>✕</ThemedText>
                </Pressable>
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
                    <Money value={n.amount} />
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
    flexDirection: 'row',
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
