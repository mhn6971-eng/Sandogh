/**
 * گفت‌وگوهای هشدار و تأیید که روی اندروید/iOS و وب کار می‌کنند.
 */

import { Alert, Platform } from 'react-native';

export function alertDialog(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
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
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'انصراف', style: 'cancel' },
    { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}
