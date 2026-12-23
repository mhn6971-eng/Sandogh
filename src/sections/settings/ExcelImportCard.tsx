/**
 * درون‌ریزی و خروجی فایل اکسل صندوق (فقط حسابدار).
 * فایل فقط در همین مرورگر خوانده می‌شود. تا «پیش‌نمایش» دیده و تأیید نشود، هیچ داده‌ای عوض نمی‌شود.
 */

import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, SectionTitle } from '@/shared/components/ui';
import { withReceiptPaidCounts } from '@/shared/domain/calc';
import { buildFundWorkbook, IMPORT_SECTION_LABELS, parseFundWorkbook, planImport, type FundDraft, type ImportSection } from '@/shared/domain/excel-io';
import { useApp } from '@/shared/domain/store';
import { backupFilename, buildBackupJson, downloadBackup } from '@/shared/utils/backup';
import { useToday } from '@/shared/utils/clock';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { toFaDigits } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';
import { readXlsx, writeXlsx } from '@/shared/utils/xlsx';
import { Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';

const SECTIONS = Object.keys(IMPORT_SECTION_LABELS) as ImportSection[];
const KIND_LABELS = { add: '＋ تازه', change: '✎ تغییر', 'app-only': 'فقط در برنامه' } as const;
const MAX_FILE_BYTES = 20_000_000;

export function ExcelImportCard() {
  const { data, applyImport } = useApp();
  const theme = useTheme();
  const today = useToday();
  const [draft, setDraft] = useState<FundDraft | null>(null);
  const [fileName, setFileName] = useState('');
  const [enabled, setEnabled] = useState<ReadonlySet<ImportSection>>(new Set(SECTIONS));
  const plan = useMemo(() => (draft ? planImport(data, draft, today, enabled) : null), [data, draft, today, enabled]);

  if (Platform.OS !== 'web') return null;

  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > MAX_FILE_BYTES) return alertDialog('فایل بزرگ است', 'حجم فایل اکسل باید کمتر از ۲۰ مگابایت باشد.');
      try {
        const parsed = parseFundWorkbook(readXlsx(new Uint8Array(await file.arrayBuffer())));
        setEnabled(new Set(SECTIONS));
        setFileName(file.name);
        setDraft(parsed);
      } catch {
        alertDialog('فایل خوانده نشد', 'این فایل اکسل (xlsx) معتبر نیست یا آسیب دیده است.');
      }
    };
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

  const pending = plan ? plan.diffs.filter((d) => enabled.has(d.section) && (d.kind === 'add' || d.kind === 'change')).length : 0;

  const apply = () => {
    if (!plan || pending === 0) return;
    confirmDialog(
      'اعمال درون‌ریزی',
      `${toFaDigits(pending)} مورد تازه یا تغییرکرده ثبت شود؟ اول یک فایل پشتیبان دانلود می‌شود. بعد از ثبت، تغییرها در همگام‌سازی به سرور هم می‌روند.`,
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
      { confirmLabel: 'پشتیبان و ثبت', destructive: false },
    );
  };

  return (
    <Card style={{ gap: Spacing.two }}>
      <SectionTitle>📗 فایل اکسل صندوق (۱۱ شیت)</SectionTitle>
      <ThemedText type="small" themeColor="textSecondary">
        فایل فقط در همین دستگاه خوانده می‌شود. اول فهرست اختلاف‌ها را می‌بینید؛ هیچ ردیفی حذف نمی‌شود و بدون تأیید شما چیزی عوض نمی‌شود.
      </ThemedText>
      <AppButton label="📂 انتخاب فایل و دیدن اختلاف‌ها" onPress={pick} />
      <AppButton label="⬇ خروجی اکسل (شامل اطلاعات شخصی اعضا)" variant="secondary" onPress={exportFile} />

      {plan ? (
        <View style={{ gap: Spacing.two }}>
          <ThemedText type="smallBold">{fileName}</ThemedText>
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
