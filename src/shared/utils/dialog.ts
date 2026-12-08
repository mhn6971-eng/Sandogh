/**
 * گفت‌وگوهای هشدار و تأیید — با ظاهر تم برنامه (DialogHost) روی وب؛ Alert بومی روی اندروید/iOS.
 */

import { Alert, Platform } from 'react-native';

import { presentDialog } from '@/shared/components/dialog-host';

export function alertDialog(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    presentDialog({ kind: 'alert', title, message, confirmLabel: 'تأیید' });
    return;
  }
  Alert.alert(title, message);
}

export function confirmDialog(
  title: string,
  message: string,
  onConfirm: () => void,
  options?: { confirmLabel?: string; destructive?: boolean },
): void {
  const confirmLabel = options?.confirmLabel ?? 'تأیید';
  const destructive = options?.destructive ?? true;

  if (Platform.OS === 'web') {
    presentDialog({ kind: 'confirm', title, message, confirmLabel, destructive, onConfirm });
    return;
  }
  Alert.alert(title, message, [
    { text: 'انصراف', style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}
