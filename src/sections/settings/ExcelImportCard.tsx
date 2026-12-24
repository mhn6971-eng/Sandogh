/**
 * درون‌ریزی و خروجی فایل اکسل صندوق (فقط حسابدار).
 * فایل فقط در همین مرورگر خوانده می‌شود. تا «پیش‌نمایش» دیده و تأیید نشود، هیچ داده‌ای عوض نمی‌شود.
 */

import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle } from '@/shared/components/ui';
import { fundPosition, withReceiptPaidCounts } from '@/shared/domain/calc';
import { buildFundWorkbook, IMPORT_SECTION_LABELS, planImport, readFundFile, type FundDraft, type ImportSection } from '@/shared/domain/excel-io';
import { useApp } from '@/shared/domain/store';
import { backupFilename, buildBackupJson, downloadBackup } from '@/shared/utils/backup';
import { useToday } from '@/shared/utils/clock';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';
import { writeXlsx, XlsxError } from '@/shared/utils/xlsx';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const SECTIONS = Object.keys(IMPORT_SECTION_LABELS) as ImportSection[];
const KIND_LABELS = { add: '＋ تازه', change: '✎ تغییر', 'app-only': 'فقط در برنامه', remove: '✕ حذف' } as const;
const MAX_FILE_BYTES = 20_000_000;
// نوع فایل هم لازم است؛ بعضی گوشی‌ها فقط با پسوند، فایل را در فهرست کم‌رنگ و غیرقابل انتخاب نشان می‌دهند
const ACCEPT = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function ExcelImportCard() {
  const { data, applyImport } = useApp();
  const theme = useTheme();
  const today = useToday();
  const [draft, setDraft] = useState<FundDraft | null>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [enabled, setEnabled] = useState<ReadonlySet<ImportSection>>(new Set(SECTIONS));
  const [exact, setExact] = useState(false);
  const plan = useMemo(() => (draft ? planImport(data, draft, today, enabled, exact) : null), [data, draft, today, enabled, exact]);
  // نتیجهٔ برنامه بعد از ثبت، کنار عددهای شیت ۰۹ خود اکسل
  const checks = useMemo(() => {
    if (!plan || !draft?.totals) return [];
    const p = fundPosition(plan.next, today);
    const t = draft.totals;
    return [
      { label: 'موجودی داخل حساب', app: p.cash, excel: t.cash },
      { label: 'طلب اقساط', app: p.receivables, excel: t.receivables },
      { label: 'موجودی کل صندوق', app: p.assets, excel: t.assets },
      { label: 'سود محاسباتی هر سهم', app: p.profitPerShare, excel: t.profitPerShare },
    ].map((c) => ({ ...c, same: Math.abs(c.app - c.excel) <= 1 }));
  }, [plan, draft, today]);
  const matches = checks.every((c) => c.same);

  if (Platform.OS !== 'web') return null;

  const read = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) return alertDialog('فایل بزرگ است', 'حجم فایل اکسل باید کمتر از ۲۰ مگابایت باشد.');
    setDraft(null);
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // یک نفس به صفحه تا «در حال خواندن» دیده شود
      await new Promise((resolve) => setTimeout(resolve, 30));
      const parsed = readFundFile(bytes);
      setEnabled(new Set(SECTIONS));
      setExact(false);
      setFileName(file.name);
      setDraft(parsed);
    } catch (error) {
      const text =
        error instanceof XlsxError
          ? error.message
          : error instanceof DOMException
            ? 'مرورگر نتوانست فایل را باز کند. فایل را در اکسل ببندید، یا اول روی دستگاه ذخیره کنید و دوباره انتخاب کنید.'
            : 'فایل آسیب دیده یا ناقص دانلود شده است. آن را در اکسل باز و دوباره به شکل xlsx ذخیره کنید.';
      alertDialog('فایل خوانده نشد', text);
    } finally {
      setReading(false);
    }
  };

  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    // در سافاری اگر ورودی داخل صفحه نباشد، گاهی انتخاب فایل خبر داده نمی‌شود
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = () => {
      const file = input.files?.[0];
      input.remove();
      if (file) void read(file);
    };
    input.oncancel = () => input.remove();
    input.click();
  };

  const exportFile = () => {
    const bytes = writeXlsx(buildFundWorkbook(withReceiptPaidCounts(data), today), formatJalaliShort(today));
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sandogh-${today}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const errors = plan ? plan.issues.filter((i) => i.level === 'error').length : 0;
  const pending = plan ? plan.diffs.filter((d) => enabled.has(d.section) && d.kind !== 'same' && d.kind !== 'app-only').length : 0;
  const removals = plan ? plan.diffs.filter((d) => enabled.has(d.section) && d.kind === 'remove').length : 0;
  const extras = plan ? plan.diffs.filter((d) => (d.section === 'deposits' || d.section === 'receipts' || d.section === 'expenses') && (d.kind === 'app-only' || d.kind === 'remove')).length : 0;

  const apply = () => {
    if (!plan || pending === 0) return;
    confirmDialog(
      'اعمال درون‌ریزی',
      `${toFaDigits(pending)} مورد ثبت شود؟${removals > 0 ? ` ${toFaDigits(removals)} ردیف که در اکسل نیست از برنامه حذف می‌شود.` : ''} اول یک فایل پشتیبان دانلود می‌شود. بعد از ثبت، تغییرها در همگام‌سازی به سرور هم می‌روند.`,
      () => {
        try {
          downloadBackup(buildBackupJson(data), backupFilename());
        } catch {
          alertDialog('پشتیبان گرفته نشد', 'درون‌ریزی انجام نشد؛ اول باید فایل پشتیبان ذخیره شود.');
          return;
        }
        const result = applyImport(plan.next);
        if (!result.ok) return alertDialog('ثبت نشد', result.error);
        setDraft(null);
        alertDialog('درون‌ریزی انجام شد ✓', 'فایل پشتیبانِ قبل از تغییر هم دانلود شد؛ آن را نگه دارید.');
      },
      { confirmLabel: 'پشتیبان و ثبت', destructive: removals > 0 },
    );
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>📗 فایل اکسل صندوق (۱۱ شیت)</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        اکسل مرجع اصلی است. فایل را انتخاب کنید، اختلاف‌ها را ببینید و تأیید کنید. فایل خروجی یک شیت جدا برای معوق‌ها هم دارد.
      </ThemedText>
      <AppButton label={reading ? 'در حال خواندن فایل…' : '📂 وارد کردن اکسل'} onPress={pick} disabled={reading} />
      <AppButton label="⬇ خروجی اکسل" variant="secondary" onPress={exportFile} />

      {plan ? (
        <View style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">{fileName}</ThemedText>
          <ThemedText type="small" style={{ color: errors > 0 ? theme.danger : theme.success }}>
            {errors > 0 ? `✕ ${toFaDigits(errors)} خطا در فایل هست؛ ردیف‌های زیر وارد نمی‌شود` : '✓ فایل بدون خطا خوانده شد'}
            {draft ? `: ${toFaDigits(draft.members.length)} عضو، ${toFaDigits(draft.deposits.length)} واریز، ${toFaDigits(draft.loans.length)} وام، ${toFaDigits(draft.receipts.length)} وصول قسط، ${toFaDigits(draft.expenses.length)} هزینه` : ''}
          </ThemedText>
          {plan.issues.map((issue, i) => (
            <ThemedText key={`${issue.where}-${i}`} type="small" style={{ color: issue.level === 'error' ? theme.danger : theme.warning }}>
              {issue.level === 'error' ? '✕' : '⚠'} {issue.where}: {issue.text}
            </ThemedText>
          ))}
          {SECTIONS.map((section) => {
            const items = plan.diffs.filter((d) => d.section === section);
            const same = items.filter((d) => d.kind === 'same').length;
            const on = enabled.has(section);
            return (
              <View key={section} style={{ gap: Spacing.one }}>
                <AppButton
                  label={`${on ? '☑' : '☐'} ${IMPORT_SECTION_LABELS[section]} — ${toFaDigits(items.length - same)} اختلاف، ${toFaDigits(same)} یکسان`}
                  variant={on ? 'secondary' : 'ghost'}
                  onPress={() =>
                    setEnabled((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(section)) next.add(section);
                      return next;
                    })
                  }
                />
                {items.map((d, i) =>
                  d.kind === 'same' ? null : (
                    <ThemedText key={`${d.title}-${i}`} type="small" themeColor={on ? 'text' : 'textSecondary'}>
                      {KIND_LABELS[d.kind]} · {d.title}
                      {d.details.length > 0 ? ` — ${d.details.join(' · ')}` : ''}
                    </ThemedText>
                  ),
                )}
              </View>
            );
          })}
          {extras > 0 ? (
            <AppButton label={`${exact ? '☑' : '☐'} دقیقاً مثل اکسل — ردیف‌هایی که در اکسل نیست حذف شود`} variant={exact ? 'secondary' : 'ghost'} onPress={() => setExact((v) => !v)} />
          ) : null}
          {checks.length > 0 ? (
            <Card style={{ gap: Spacing.one }}>
              <ThemedText type="smallBold" style={{ color: matches ? theme.success : theme.warning }}>
                {matches ? '✓ بعد از ثبت، عددهای برنامه با اکسل یکی است' : '⚠ بعد از ثبت، بعضی عددها با اکسل فرق دارد'}
              </ThemedText>
              {checks.map((c) => (
                <ThemedText key={c.label} type="small" themeColor="textSecondary">
                  {c.label}: {formatRial(c.app)}{c.same ? ' ✓' : ` — اکسل: ${formatRial(c.excel)}`}
                </ThemedText>
              ))}
              {!matches && extras > 0 && !exact ? (
                <ThemedText type="small" style={{ color: theme.warning }}>
                  بعضی ردیف‌ها فقط در برنامه است و در اکسل نیست. اگر اکسل درست است، «دقیقاً مثل اکسل» را بزنید.
                </ThemedText>
              ) : null}
            </Card>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            در «تغییر»، مقدار اول مقدار فعلی برنامه و مقدار بعد از ← مقدار اکسل است.
          </ThemedText>
          <AppButton label={pending > 0 ? `ثبت ${toFaDigits(pending)} مورد انتخاب‌شده` : 'اختلافی برای ثبت نیست'} onPress={apply} disabled={pending === 0} />
          <AppButton label="انصراف" variant="ghost" onPress={() => setDraft(null)} />
        </View>
      ) : null}
    </Card>
  );
}
