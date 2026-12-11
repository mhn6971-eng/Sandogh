/**
 * میزبان گفت‌وگوهای تم‌دار — جایگزین window.alert/confirm بومی مرورگر.
 * ظاهر مطابق تم برنامه (RTL، کارت، دکمه‌های AppButton).
 */
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';
import { AppButton, Card } from '@/shared/components/ui';
import { ThemedText } from '@/shared/components/themed-text';

export type DialogRequest = {
  kind: 'alert' | 'confirm';
  title: string;
  message?: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm?: () => void;
};

type Bridge = { show: (req: DialogRequest) => void; close: () => void };

let dialogOpen = false;

/** آیا گفت‌وگویی باز است؟ (نگهبان خروج با این تابع بکِ گوشی را به گفت‌وگو می‌رساند) */
export function isDialogOpen(): boolean {
  return dialogOpen;
}

/** بستن گفت‌وگو از بیرون (مثلاً با دکمهٔ بازگشت گوشی) */
export function closeDialog(): void {
  bridge?.close();
}

let bridge: Bridge | null = null;

/** داخلی — dialog.ts با این تابع گفت‌وگو را نمایش می‌دهد. */
export function presentDialog(req: DialogRequest): void {
  if (bridge) {
    bridge.show(req);
    return;
  }
  // اگر میزبان هنوز نصب نشده، حداقل پیام بومی بیفتد (نباید رخ دهد)
  if (req.kind === 'alert') {
    window.alert(req.message ? `${req.title}\n\n${req.message}` : req.title);
  } else if (window.confirm(req.message ? `${req.title}\n\n${req.message}` : req.title)) {
    req.onConfirm?.();
  }
}

export function DialogHost() {
  const theme = useTheme();
  const [item, setItem] = useState<DialogRequest | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    bridge = {
      show: (req) => {
        if (busyRef.current) {
          // گفت‌وگوی دیگری باز است — بعد از بستن نمایش داده می‌شود
          setTimeout(() => bridge?.show(req), 350);
          return;
        }
        busyRef.current = true;
        dialogOpen = true;
        setItem(req);
      },
      close: () => {
        dialogOpen = false;
        setItem(null);
        busyRef.current = false;
      },
    };
    return () => {
      bridge = null;
      dialogOpen = false;
      busyRef.current = false;
    };
  }, []);

  const close = () => {
    dialogOpen = false;
    setItem(null);
    busyRef.current = false;
  };

  return (
    <Modal visible={item !== null} transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(10,18,40,0.45)' }]}>
        <Card style={[styles.card, { borderColor: theme.primary, backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="subtitle" style={{ color: theme.text, textAlign: 'center' }}>
            {item?.title}
          </ThemedText>
          {!!item?.message && (
            <ScrollView style={{ maxHeight: 320, marginTop: 8 }}>
              <ThemedText type="default" style={{ color: theme.textSecondary, textAlign: 'center' }}>
                {item.message}
              </ThemedText>
            </ScrollView>
          )}
          <View style={styles.row}>
            {item?.kind === 'confirm' && (
              <AppButton label="انصراف" variant="ghost" onPress={close} style={{ flex: 1 }} />
            )}
            <AppButton
              label={item?.confirmLabel ?? 'تأیید'}
              variant={item?.destructive ? 'danger' : 'primary'}
              onPress={() => {
                const fn = item?.onConfirm;
                close();
                fn?.();
              }}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 2,
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  row: {
    flexDirection: 'row-reverse',
    gap: 10,
    marginTop: 6,
  },
});
