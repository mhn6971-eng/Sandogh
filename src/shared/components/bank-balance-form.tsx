/**
 * فرم ماندهٔ بانک: مبلغ + تاریخ مبنا + وضعیت تطبیق — یک فرم برای «جمع‌بندی صندوق» و «تنظیمات».
 * بعد از تاریخ مبنا، واریز، وصول، هزینه و وام پرداخت‌شده از روی تاریخ خودشان به مانده اضافه/کم می‌شوند.
 */

import { useState } from 'react';

import { JalaliDatePicker } from '@/shared/components/jalali-date-picker';
import { ThemedText } from '@/shared/components/themed-text';
import { AmountField, AppButton } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { alertDialog, confirmDialog } from '@/shared/utils/dialog';
import { formatRial, hasMinus, parseSignedAmount } from '@/shared/utils/format';
import { formatJalaliShort, todayISO, type ISODate } from '@/shared/utils/jalali';

export function BankBalanceForm({ onSaved }: { onSaved?: () => void }) {
  const { data, setAnnouncedBalance } = useApp();
  const [text, setText] = useState(String(data.settings.announcedAccountBalance));
  const [date, setDate] = useState<ISODate | null>(data.settings.bankBaseDate ?? null);
  const [reconciled, setReconciled] = useState(data.settings.bankReconciled === true);

  const save = () => {
    const amount = parseSignedAmount(text);
    if (amount === null) return alertDialog('مبلغ نامعتبر', 'یک مبلغ ریالی معتبر وارد کنید.');
    if (!date) return alertDialog('تاریخ مبنا لازم است', 'تاریخ همان مانده را از صورت‌حساب بانک وارد کنید.');
    if (date > todayISO()) return alertDialog('تاریخ نامعتبر', 'تاریخ ماندهٔ بانک نمی‌تواند در آینده باشد.');
    confirmDialog(
      'ذخیرهٔ ماندهٔ بانک',
      `ماندهٔ بانک در پایان ${formatJalaliShort(date)}: ${formatRial(amount)}\n\nگردش‌های بعد از این تاریخ خودکار حساب می‌شوند. ذخیره شود؟`,
      () => {
        setAnnouncedBalance(amount, date, reconciled);
        onSaved?.();
      },
      { confirmLabel: 'ذخیره', destructive: false },
    );
  };

  return (
    <>
      <AmountField label="ماندهٔ بانک در تاریخ مبنا (ریال)" value={text} onChangeText={setText} keyboardType="number-pad" allowNegative />
      {/* صفحه‌کلید عددی گوشی علامت منفی ندارد */}
      <AppButton
        label={hasMinus(text) ? '☑ مانده منفی است' : '☐ مانده منفی است'}
        variant="ghost"
        onPress={() => setText((v) => (hasMinus(v) ? v.replace(/[-−–]/g, '') : `-${v}`))}
      />
      <JalaliDatePicker label="تاریخ مبنای مانده (شمسی)" value={date} onChange={setDate} />
      <AppButton
        label={reconciled ? '☑ با صورت‌حساب بانک تطبیق شده' : '☐ هنوز با صورت‌حساب بانک تطبیق نشده'}
        variant="ghost"
        onPress={() => setReconciled((v) => !v)}
      />
      <ThemedText type="small" themeColor="textSecondary">
        هر واریز، وصول، هزینه یا وامی که تاریخش بعد از تاریخ مبنا است، خودکار حساب می‌شود؛ گردش‌های تا همان روز داخل مانده‌اند و دوباره
        شمرده نمی‌شوند.
      </ThemedText>
      <AppButton label="ذخیرهٔ ماندهٔ بانک" onPress={save} />
    </>
  );
}
