/**
 * صفحهٔ «اعضا» — مدیریت اعضا و تعداد سهم‌ها.
 */

import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, Pill, SectionTitle, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useApp, type MemberInput } from '@/shared/domain/store';
import { useTheme } from '@/theme/use-theme';
import { confirmDialog } from '@/shared/utils/dialog';
import { formatNumber, formatRial, parsePositiveInt } from '@/shared/utils/format';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';

const EMPTY_FORM: MemberInput = { fullName: '', shares: 1, note: '' };

export default function MembersScreen() {
  const { data, addMember, updateMember, deleteMember } = useApp();
  const { user, logout } = useAuth();
  const theme = useTheme();

  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberInput>(EMPTY_FORM);
  const [sharesText, setSharesText] = useState('1');
  const [formError, setFormError] = useState<string | null>(null);

  const rate = data.settings.monthlyRatePerShare;
  const totalShares = useMemo(() => data.members.reduce((s, m) => s + m.shares, 0), [data.members]);

  const rows = useMemo(() => {
    const q = query.trim();
    return [...data.members]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter((m) => !q || m.fullName.includes(q) || m.code.toLowerCase().includes(q.toLowerCase()));
  }, [data.members, query]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSharesText('1');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (id: string) => {
    const m = data.members.find((x) => x.id === id);
    if (!m) return;
    setEditingId(id);
    setForm({ fullName: m.fullName, shares: m.shares, note: m.note });
    setSharesText(String(m.shares));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = () => {
    const shares = parsePositiveInt(sharesText);
    if (!form.fullName.trim()) {
      setFormError('نام عضو الزامی است.');
      return;
    }
    if (shares === null || shares > 10) {
      setFormError('تعداد سهم باید عددی صحیح بین ۱ تا ۱۰ باشد.');
      return;
    }
    const input: MemberInput = { fullName: form.fullName.trim(), shares, note: form.note.trim() };
    if (editingId) {
      updateMember(editingId, input);
    } else {
      addMember(input);
    }
    setFormOpen(false);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText type="subtitle">{data.settings.fundName}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {formatNumber(data.members.length)} عضو · {formatNumber(totalShares)} سهم
              {user ? ` · کاربر: ${user.username} (${ROLE_LABELS[user.role]})` : ''}
            </ThemedText>
          </View>
          <AppButton label={formOpen ? 'بستن فرم' : '＋ عضو جدید'} onPress={() => (formOpen ? setFormOpen(false) : openAdd())} />
          <AppButton
            label="خروج"
            variant="ghost"
            onPress={() => confirmDialog('خروج از حساب', 'از حساب خود خارج می‌شوید؟', logout, { confirmLabel: 'خروج', destructive: false })}
          />
        </View>

        {/* فرم افزودن/ویرایش */}
        {formOpen ? (
          <Card style={{ gap: Spacing.three }}>
            <SectionTitle>{editingId ? 'ویرایش عضو' : 'افزودن عضو جدید'}</SectionTitle>
            <TextField
              label="نام و نام خانوادگی *"
              value={form.fullName}
              onChangeText={(t) => {
                setForm((f) => ({ ...f, fullName: t }));
                if (formError) setFormError(null);
              }}
              placeholder="مثلاً رضا اکبری"
            />
            <TextField
              label="تعداد سهم *"
              value={sharesText}
              onChangeText={(t) => {
                setSharesText(t);
                if (formError) setFormError(null);
              }}
              keyboardType="numeric"
              placeholder="۱"
              hint={`مبلغ مقرر ماهانه = سهم × ${formatRial(rate)}`}
            />
            <TextField label="یادداشت" value={form.note} onChangeText={(t) => setForm((f) => ({ ...f, note: t}))} placeholder="اختیاری" />
            {formError ? (
              <ThemedText type="small" style={{ color: theme.danger }}>
                {formError}
              </ThemedText>
            ) : null}
            <View style={styles.formActions}>
              <AppButton label={editingId ? 'ذخیرهٔ تغییرات' : 'ثبت عضو'} onPress={handleSave} style={{ flex: 1 }} />
              <AppButton label="انصراف" variant="ghost" onPress={() => setFormOpen(false)} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : null}

        {/* جستجو */}
        <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی نام یا کد عضو…" />

        {/* جدول اعضا */}
        {rows.length === 0 ? (
          <EmptyState title="عضوی پیدا نشد" message="عبارت دیگری جستجو کنید یا عضو جدید ثبت کنید." />
        ) : (
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <TableHead cells={['کد', 'نام عضو', 'سهم', 'مبلغ ماهانه', 'عملیات']} widths={[1, 2.4, 0.8, 1.8, 1.4]} />
            {rows.map((m, i) => (
              <ZebraRow key={m.id} index={i}>
                <View style={{ flex: 1 }}>
                  <ThemedText type="small">{m.code}</ThemedText>
                </View>
                <View style={{ flex: 2.4 }}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {m.fullName}
                  </ThemedText>
                </View>
                <View style={{ flex: 0.8 }}>
                  <Pill label={`${formatNumber(m.shares)} سهم`} tone="primary" />
                </View>
                <View style={{ flex: 1.8 }}>
                  <ThemedText type="small">{formatRial(m.shares * rate)}</ThemedText>
                </View>
                <View style={[{ flex: 1.4 }, styles.rowActions]}>
                  <AppButton label="ویرایش" variant="secondary" onPress={() => openEdit(m.id)} style={styles.rowButton} />
                  <AppButton
                    label="حذف"
                    variant="danger"
                    onPress={() =>
                      confirmDialog(
                        'حذف عضو',
                        `${m.fullName} و همهٔ واریزی‌هایش حذف می‌شوند. مطمئن هستید؟`,
                        () => deleteMember(m.id),
                        { confirmLabel: 'حذف' },
                      )
                    }
                    style={styles.rowButton}
                  />
                </View>
              </ZebraRow>
            ))}
            <View style={[styles.totalsRow, { backgroundColor: theme.backgroundSelected }]}>
              <ThemedText type="smallBold">مجموع سهم‌های صندوق: {formatNumber(totalShares)} سهم</ThemedText>
              <ThemedText type="smallBold">جمع مبلغ مقرر ماهانه: {formatRial(totalShares * rate)}</ThemedText>
            </View>
          </Card>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          مبلغ پایهٔ هر سهم تا پایان آبان ۱۴۰۵: {formatRial(data.settings.basePerShareUntilAban1405)} (در گزارش هر عضو نمایش داده می‌شود).
        </ThemedText>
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
    gap: Spacing.three,
  },
  formActions: {
    flexDirection: 'row-reverse',
    gap: Spacing.two,
  },
  rowActions: {
    flexDirection: 'row-reverse',
    gap: Spacing.one,
  },
  rowButton: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.two,
  },
  totalsRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
});
