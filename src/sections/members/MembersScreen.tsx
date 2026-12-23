/**
 * صفحهٔ «اعضا» — فقط اطلاعات اعضا (بدون مبالغ مالی).
 *
 * فیلدها: نام کاربری، نام و نام خانوادگی، نام پدر، تعداد سهم،
 * شماره تماس، کد ملی، تاریخ عضویت.
 */

import { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/shared/components/screen-header';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton, Card, EmptyState, Pill, SectionTitle, TableHead, TextField, ZebraRow } from '@/shared/components/ui';
import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { ExportHeader, PdfButton, SendPdfButton, exportAreaStyle, useExportRef } from '@/shared/components/pdf-button';
import { SyncButton } from '@/shared/components/sync-button';
import { ROLE_LABELS, useAuth } from '@/shared/domain/auth';
import { reservedMemberCodes } from '@/shared/domain/excel-io';
import { nextMemberCode, useApp, type MemberInput } from '@/shared/domain/store';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { backupFilename, buildBackupJson, downloadBackup, parseBackup, pickBackupFile } from '@/shared/utils/backup';
import { formatNumber, normalizeDigits, parseAmount, parsePositiveInt, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort, type ISODate } from '@/shared/utils/jalali';
import { MaxContentWidth, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const EMPTY_FORM: MemberInput = {
  username: '',
  fullName: '',
  fatherName: '',
  shares: 1,
  phone: '',
  nationalId: '',
  joinedAt: null,
  baseUntilAban: 0,
};

export default function MembersScreen() {
  const { data, addMember, updateMember, deleteMember, restoreBackup } = useApp();
  const { user, logout } = useAuth();
  const theme = useTheme();
  const exportRef = useExportRef();

  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberInput>(EMPTY_FORM);
  const [sharesText, setSharesText] = useState('1');
  const [baseText, setBaseText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  const { width } = useWindowDimensions();
  const isNarrow = width < 720;

  const totalShares = useMemo(() => data.members.reduce((s, m) => s + m.shares, 0), [data.members]);

  const reserved = useMemo(() => reservedMemberCodes(data.members), [data.members]);

  const rows = useMemo(() => {
    const q = query.trim();
    return [...data.members]
      .sort((a, b) => a.code.localeCompare(b.code))
      .filter(
        (m) =>
          !q ||
          m.fullName.includes(q) ||
          m.username.includes(q) ||
          m.nationalId.includes(q) ||
          m.phone.includes(q) ||
          m.code.toLowerCase().includes(q.toLowerCase()),
      );
  }, [data.members, query]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSharesText('1');
    setBaseText('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (id: string) => {
    const m = data.members.find((x) => x.id === id);
    if (!m) return;
    setEditingId(id);
    setForm({
      username: m.username,
      fullName: m.fullName,
      fatherName: m.fatherName,
      shares: m.shares,
      phone: m.phone,
      nationalId: m.nationalId,
      joinedAt: m.joinedAt,
      baseUntilAban: m.baseUntilAban,
      accountNumber: m.accountNumber,
      cardNumber: m.cardNumber,
      sheba: m.sheba,
    });
    setSharesText(String(m.shares));
    setBaseText(String(m.baseUntilAban));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = () => {
    const shares = parsePositiveInt(sharesText);
    const fullName = form.fullName.trim();

    // نام کاربری همیشه = کد عضو (طبق اکسل)
    const username = editingId ?? '';

    if (!fullName) {
      setFormError('نام و نام خانوادگی الزامی است.');
      return;
    }
    if (shares === null || shares > 10) {
      setFormError('تعداد سهم باید عددی صحیح بین ۱ تا ۱۰ باشد.');
      return;
    }
    const nationalId = form.nationalId.trim();
    if (nationalId && !/^\d{5,15}$/.test(normalizeDigits(nationalId))) {
      setFormError('کد ملی باید فقط عدد باشد.');
      return;
    }
    // ماندهٔ پایه: اگر وارد نشده باشد، پیش‌فرض = سهم × مبلغ پایه
    const baseInput = parseAmount(baseText);
    const base = baseText.trim() === '' ? shares * data.settings.basePerShareUntilAban1405 : baseInput;
    if (base === null) {
      setFormError('ماندهٔ پایه باید مبلغی معتبر باشد (یا خالی بگذارید).');
      return;
    }

    const input: MemberInput = {
      username,
      fullName,
      fatherName: form.fatherName.trim(),
      shares,
      phone: form.phone.trim(),
      nationalId,
      joinedAt: form.joinedAt,
      baseUntilAban: base,
      accountNumber: form.accountNumber?.trim(),
      cardNumber: form.cardNumber?.trim(),
      sheba: form.sheba?.trim(),
    };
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
        <ScreenHeader
          title={data.settings.fundName}
          subtitle={`${formatNumber(data.members.length)} عضو · ${formatNumber(totalShares)} سهم${user ? ` · کاربر: ${user.username} (${ROLE_LABELS[user.role]})` : ''}`}
        >
          <PdfButton captureRef={exportRef} filename="sandogh-members.pdf" />
          <SendPdfButton captureRef={exportRef} filename="sandogh-members.pdf" />
          <SyncButton />
          <AppButton label={formOpen ? 'بستن فرم' : '＋ عضو جدید'} onPress={() => (formOpen ? setFormOpen(false) : openAdd())} />
          <AppButton
            label="خروج"
            variant="ghost"
            onPress={() => confirmDialog('خروج از حساب', 'از حساب خود خارج می‌شوید؟', logout, { confirmLabel: 'خروج', destructive: false })}
          />
        </ScreenHeader>

        {/* فرم افزودن/ویرایش */}
        {formOpen ? (
          <Card style={{ gap: Spacing.three }}>
            <SectionTitle>{editingId ? 'ویرایش عضو' : 'افزودن عضو جدید'}</SectionTitle>
            {/* نام کاربری = کد عضو (N001…) — طبق اکسل، جدا نیست */}
            <View style={styles.detailRow}>
              <ThemedText type="small" themeColor="textSecondary">نام کاربری (= کد عضو)</ThemedText>
              <ThemedText type="smallBold">{editingId ?? `خودکار — ${nextMemberCode(data.members)}`}</ThemedText>
            </View>
            <TextField
              label="نام و نام خانوادگی *"
              value={form.fullName}
              onChangeText={(t) => {
                setForm((f) => ({ ...f, fullName: t }));
                if (formError) setFormError(null);
              }}
              placeholder="مثلاً علی رضایی"
            />
            <TextField
              label="نام پدر"
              value={form.fatherName}
              onChangeText={(t) => setForm((f) => ({ ...f, fatherName: t }))}
              placeholder="اختیاری"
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
            />
            <TextField
              label="شماره تماس"
              value={form.phone}
              onChangeText={(t) => setForm((f) => ({ ...f, phone: t }))}
              placeholder="اختیاری"
              keyboardType="phone-pad"
            />
            <TextField
              label="کد ملی"
              value={form.nationalId}
              onChangeText={(t) => {
                setForm((f) => ({ ...f, nationalId: t }));
                if (formError) setFormError(null);
              }}
              placeholder="اختیاری"
              keyboardType="numeric"
            />
            <TextField label="شماره حساب" value={form.accountNumber ?? ''} onChangeText={(t) => setForm((f) => ({ ...f, accountNumber: t }))} placeholder="اختیاری — محرمانه" />
            <TextField label="شماره کارت" value={form.cardNumber ?? ''} onChangeText={(t) => setForm((f) => ({ ...f, cardNumber: t }))} placeholder="اختیاری — محرمانه" keyboardType="numeric" />
            <TextField label="شماره شبا" value={form.sheba ?? ''} onChangeText={(t) => setForm((f) => ({ ...f, sheba: t }))} placeholder="اختیاری — محرمانه" autoCapitalize="characters" />
            <JalaliDatePicker label="تاریخ عضویت" value={form.joinedAt} onChange={(iso: ISODate | null) => setForm((f) => ({ ...f, joinedAt: iso }))} optional />
            <AmountField
              label="ماندهٔ پایه تا پایان آبان ۱۴۰۵ (ریال)"
              value={baseText}
              onChangeText={(t) => {
                setBaseText(t);
                if (formError) setFormError(null);
              }}
              keyboardType="numeric"
              placeholder="خالی = پیش‌فرض"
              hint={`پیش‌فرض: تعداد سهم × ${formatNumber(data.settings.basePerShareUntilAban1405)} ریال`}
            />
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

        {reserved.length > 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            کدهای رزرو (بدون عضو و بدون سهم): {reserved.join('، ')}
          </ThemedText>
        ) : null}

        {/* جستجو */}
        <TextField label="جستجو" value={query} onChangeText={setQuery} placeholder="جستجوی نام، نام کاربری یا کد ملی…" />

        {/* جدول اطلاعات اعضا — دسکتاپ: جدول · موبایل: کارت‌های کم‌شلوغ + «اطلاعات» در صفحهٔ جدا */}
        {rows.length === 0 ? (
          <EmptyState title="عضوی پیدا نشد" message="عبارت دیگری جستجو کنید یا عضو جدید ثبت کنید." />
        ) : isNarrow ? (
          <View style={{ gap: Spacing.two }}>
            {rows.map((m) => (
              <Card key={m.id} style={{ gap: Spacing.two }}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <ThemedText type="smallBold" numberOfLines={1}>
                      {m.fullName}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {m.username || '—'} · {toFaDigits(m.shares)} سهم
                    </ThemedText>
                  </View>
                  <AppButton label="اطلاعات" variant="ghost" onPress={() => setDetailId(m.id)} />
                </View>
              </Card>
            ))}
          </View>
        ) : (
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
              <View style={{ minWidth: 900, flexGrow: 1 }}>
                <TableHead
                  cells={['نام کاربری', 'نام و نام خانوادگی', 'نام پدر', 'سهم', 'شماره تماس', 'کد ملی', 'تاریخ عضویت', 'عملیات']}
                  widths={[1.2, 2, 1.3, 0.6, 1.3, 1.2, 1.2, 1.8]}
                />
                {rows.map((m, i) => (
                  <ZebraRow key={m.id} index={i}>
                    <View style={{ flex: 1.2 }}>
                      <ThemedText type="smallBold">{m.username || '—'}</ThemedText>
                    </View>
                    <View style={{ flex: 2 }}>
                      <ThemedText type="smallBold" numberOfLines={1}>
                        {m.fullName}
                      </ThemedText>
                      {m.status === 'closed' ? <Pill label="تسویه شد" tone="neutral" /> : null}
                    </View>
                    <View style={{ flex: 1.3 }}>
                      <ThemedText type="small">{m.fatherName || '—'}</ThemedText>
                    </View>
                    <View style={{ flex: 0.6 }}>
                      <Pill label={toFaDigits(m.shares)} tone="primary" />
                    </View>
                    <View style={{ flex: 1.3 }}>
                      <ThemedText type="small">{m.phone || '—'}</ThemedText>
                    </View>
                    <View style={{ flex: 1.2 }}>
                      <ThemedText type="small">{m.nationalId || '—'}</ThemedText>
                    </View>
                    <View style={{ flex: 1.2 }}>
                      <ThemedText type="small">{m.joinedAt ? formatJalaliShort(m.joinedAt) : '—'}</ThemedText>
                    </View>
                    <View style={[{ flex: 1.8 }, styles.rowActions]}>
                      <AppButton label="ویرایش" variant="secondary" onPress={() => openEdit(m.id)} style={styles.rowButton} />
                      <AppButton
                        label="حذف"
                        variant="danger"
                        onPress={() =>
                          confirmDialog('حذف عضو', `${m.fullName} و همهٔ واریزی‌هایش حذف می‌شوند. مطمئن هستید؟`, () => deleteMember(m.id), {
                            confirmLabel: 'حذف',
                          })
                        }
                        style={styles.rowButton}
                      />
                    </View>
                  </ZebraRow>
                ))}
                <View style={[styles.totalsRow, { backgroundColor: theme.backgroundSelected }]}>
                  <ThemedText type="smallBold">مجموع سهم‌های صندوق: {formatNumber(totalShares)} سهم</ThemedText>
                </View>
              </View>
            </ScrollView>
          </Card>
        )}

        {/* پشتیبان‌گیری از داده‌ها */}
        <Card style={{ gap: Spacing.two }}>
          <SectionTitle>پشتیبان‌گیری از داده‌ها</SectionTitle>
          <ThemedText type="small" themeColor="textSecondary">
            داده‌ها روی همین دستگاه ذخیره می‌شوند؛ برای این‌که چیزی از بین نرود، هر چند وقت یک‌بار فایل پشتیبان
            بگیرید. بازیابی، همهٔ داده‌های فعلی را با محتوای فایل جایگزین می‌کند.
          </ThemedText>
          <View style={styles.rowActions}>
            <AppButton
              label="⬇ دریافت فایل پشتیبان"
              variant="secondary"
              onPress={() => {
                try {
                  downloadBackup(buildBackupJson(data), backupFilename());
                } catch {
                  alertDialog('خطا', 'دریافت فایل پشتیبان ممکن نشد.');
                }
              }}
            />
            <AppButton
              label="⬆ بازیابی از فایل"
              variant="ghost"
              onPress={async () => {
                const text = await pickBackupFile();
                if (!text) return;
                const parsed = parseBackup(text);
                if (!parsed.ok) {
                  alertDialog('فایل معتبر نیست', parsed.error);
                  return;
                }
                confirmDialog(
                  'بازیابی از فایل پشتیبان',
                  'همهٔ داده‌های فعلی با محتوای فایل جایگزین می‌شود. مطمئنید؟',
                  () => {
                    const result = restoreBackup(text);
                    if (result.ok) {
                      alertDialog('بازیابی انجام شد', 'داده‌ها از فایل پشتیبان جایگزین شدند.');
                    } else {
                      alertDialog('بازیابی ناموفق', result.error);
                    }
                  },
                  { confirmLabel: 'بازیابی' },
                );
              }}
            />
          </View>
        </Card>

        {/* ناحیهٔ خروجی PDF (بیرون از دید) */}
        <View ref={exportRef} style={exportAreaStyle.area} collapsable={false}>
          <ExportHeader title="فهرست اعضا" subtitle={`${formatNumber(data.members.length)} عضو · ${formatNumber(totalShares)} سهم`} />
          <TableHead
            cells={['نام کاربری', 'نام و نام خانوادگی', 'نام پدر', 'سهم', 'شماره تماس', 'کد ملی', 'تاریخ عضویت']}
            widths={[1.2, 2, 1.3, 0.6, 1.3, 1.2, 1.2]}
          />
          {rows.map((m, i) => (
            <ZebraRow key={`x${m.id}`} index={i}>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="small">{m.username || '—'}</ThemedText>
              </View>
              <View style={{ flex: 2 }}>
                <ThemedText type="smallBold">{m.fullName}</ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{m.fatherName || '—'}</ThemedText>
              </View>
              <View style={{ flex: 0.6 }}>
                <ThemedText type="small">{toFaDigits(m.shares)}</ThemedText>
              </View>
              <View style={{ flex: 1.3 }}>
                <ThemedText type="small">{m.phone || '—'}</ThemedText>
              </View>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="small">{m.nationalId || '—'}</ThemedText>
              </View>
              <View style={{ flex: 1.2 }}>
                <ThemedText type="small">{m.joinedAt ? formatJalaliShort(m.joinedAt) : '—'}</ThemedText>
              </View>
            </ZebraRow>
          ))}
          <ThemedText type="smallBold">مجموع سهم‌ها: {formatNumber(totalShares)} سهم</ThemedText>
        </View>
      </ScrollView>

      {/* صفحهٔ جدا: اطلاعات کامل عضو (نمای موبایل) */}
      <Modal visible={detailId !== null} animationType="slide" onRequestClose={() => setDetailId(null)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={styles.modalHeader}>
            <ThemedText type="subtitle" style={{ flex: 1 }}>
              اطلاعات عضو
            </ThemedText>
            <AppButton label="بستن ✕" variant="secondary" onPress={() => setDetailId(null)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalContent}>
            {(() => {
              const m = data.members.find((x) => x.id === detailId);
              if (!m) return <EmptyState title="عضوی نیست" message="عضو موردنظر پیدا نشد." />;
              return (
                <Card style={{ gap: Spacing.two }}>
                  <SectionTitle>{m.fullName}</SectionTitle>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">نام کاربری</ThemedText>
                    <ThemedText type="smallBold">{m.username || '—'}</ThemedText>
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">نام پدر</ThemedText>
                    <ThemedText type="smallBold">{m.fatherName || '—'}</ThemedText>
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">تعداد سهم</ThemedText>
                    <Pill label={toFaDigits(m.shares)} tone="primary" />
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">شماره تماس</ThemedText>
                    <ThemedText type="smallBold">{m.phone || '—'}</ThemedText>
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">کد ملی</ThemedText>
                    <ThemedText type="smallBold">{m.nationalId || '—'}</ThemedText>
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">تاریخ عضویت</ThemedText>
                    <ThemedText type="smallBold">{m.joinedAt ? formatJalaliShort(m.joinedAt) : '—'}</ThemedText>
                  </View>
                  <View style={styles.detailRow}>
                    <ThemedText type="small" themeColor="textSecondary">وضعیت عضویت</ThemedText>
                    <Pill label={m.status === 'closed' ? `تسویه شد${m.closedAt ? ` (${formatJalaliShort(m.closedAt)})` : ''}` : 'فعال'} tone={m.status === 'closed' ? 'neutral' : 'success'} />
                  </View>
                  <View style={styles.formActions}>
                    <AppButton
                      label="ویرایش"
                      variant="secondary"
                      style={{ flex: 1 }}
                      onPress={() => {
                        setDetailId(null);
                        openEdit(m.id);
                      }}
                    />
                    <AppButton
                      label="حذف"
                      variant="danger"
                      style={{ flex: 1 }}
                      onPress={() =>
                        confirmDialog('حذف عضو', `${m.fullName} و همهٔ واریزی‌هایش حذف می‌شوند. مطمئن هستید؟`, () => {
                          setDetailId(null);
                          deleteMember(m.id);
                        }, { confirmLabel: 'حذف' })
                      }
                    />
                  </View>
                </Card>
              );
            })()}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  formActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: 4,
  },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
  },
  modalContent: { padding: Spacing.three, paddingTop: 0 },
  rowActions: {
    flexDirection: 'row',
    gap: Spacing.one,
  },
  rowButton: {
    paddingVertical: Spacing.one + 2,
    paddingHorizontal: Spacing.two,
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
});
