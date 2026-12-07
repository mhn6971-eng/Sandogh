/**
 * 📁 پوشهٔ فایل‌ها — دکمهٔ شناور گوشهٔ برنامه:
 * ۱) عکس فیش‌های واریزی (مشاهده/دانلود) ۲) اصل کدها و برنامهٔ اصلی ۳) پرامپت ساخت کلی برنامه.
 */

import { useMemo, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MASTER_PROMPT, masterPromptFilename } from '@/shared/assets/master-prompt';
import { ThemedText } from '@/shared/components/themed-text';
import { AppButton, Card, EmptyState, SectionTitle } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { Radius, Spacing } from '@/theme/theme';
import { useTheme } from '@/theme/use-theme';
import { formatRial } from '@/shared/utils/format';
import { formatJalaliShort } from '@/shared/utils/jalali';

const REPO_URL = 'https://github.com/mhn6971-eng/Sandogh';
const PROGRAM_ZIP_URL = 'https://raw.githubusercontent.com/mhn6971-eng/Sandogh/arena/61e113e6-sandogh/release/sandogh-web-v2.zip';

function downloadFile(filename: string, content: BlobPart, mime: string): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function FilesFolder() {
  const { data } = useApp();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const receipts = useMemo(
    () =>
      data.payments
        .filter((p) => p.receiptImage)
        .map((p) => ({ payment: p, member: data.members.find((m) => m.id === p.memberId) ?? null })),
    [data.payments, data.members],
  );

  return (
    <>
      {/* دکمهٔ شناور گوشهٔ صفحه */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="پوشهٔ فایل‌ها"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.fab, { backgroundColor: theme.primary, opacity: pressed ? 0.7 : 1 }]}
      >
        <ThemedText style={{ color: theme.onPrimary, fontSize: 18 }}>📁</ThemedText>
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={styles.header}>
            <ThemedText type="subtitle">📁 پوشهٔ فایل‌ها</ThemedText>
            <AppButton label="بستن" variant="ghost" onPress={() => setOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three }}>
            {/* ۱) عکس فیش‌های واریزی */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>🧾 عکس فیش‌های واریزی</SectionTitle>
              {receipts.length === 0 ? (
                <EmptyState title="فیشی ثبت نشده" message="عکس فیش واریزها این‌جا نگهداری می‌شود." />
              ) : (
                receipts.map(({ payment, member }) => (
                  <Pressable
                    key={payment.id}
                    onPress={() => setPreview(payment.receiptImage ?? null)}
                    style={[styles.receiptRow, { borderColor: theme.border }]}
                  >
                    <Image source={{ uri: payment.receiptImage ?? '' }} style={styles.thumb} resizeMode="cover" />
                    <View style={{ flex: 1, gap: 2 }}>
                      <ThemedText type="smallBold">{member?.fullName ?? payment.memberId}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {payment.depositDate ? formatJalaliShort(payment.depositDate) : `${payment.year}/${payment.month}`} ·{' '}
                        {formatRial(payment.amount)}
                      </ThemedText>
                    </View>
                    <AppButton
                      label="دانلود"
                      variant="ghost"
                      onPress={() => downloadFile(`fishe-${payment.id}.jpg`, payment.receiptImage ?? '', 'image/jpeg')}
                    />
                  </Pressable>
                ))
              )}
            </Card>

            {/* ۲) اصل کدها و برنامهٔ اصلی */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>💻 اصل کدها و برنامهٔ اصلی</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                نسخهٔ کامل برنامه (zip) و مخزن کدها در گیت‌هاب — همیشه آخرین نسخهٔ منتشرشده.
              </ThemedText>
              <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, flexWrap: 'wrap' }}>
                <AppButton
                  label="⬇ دانلود برنامه (zip)"
                  variant="primary"
                  onPress={() => {
                    if (Platform.OS === 'web') {
                      const a = document.createElement('a');
                      a.href = PROGRAM_ZIP_URL;
                      a.download = 'sandogh-web.zip';
                      a.target = '_blank';
                      a.rel = 'noreferrer';
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                    } else {
                      void Linking.openURL(PROGRAM_ZIP_URL);
                    }
                  }}
                />
                <AppButton label="کدها در گیت‌هاب" variant="secondary" onPress={() => void Linking.openURL(REPO_URL)} />
              </View>
            </Card>

            {/* ۳) پرامپت ساخت کلی برنامه */}
            <Card style={{ gap: Spacing.two }}>
              <SectionTitle>📝 پرامپت ساخت کلی برنامه</SectionTitle>
              <ThemedText type="small" themeColor="textSecondary">
                این پرامپت کامل و جزءبه‌جـزء است؛ با دادن آن به یک دستیار برنامه‌نویس، «عین همین برنامه» ساخته می‌شود.
              </ThemedText>
              <View style={{ flexDirection: 'row-reverse', gap: Spacing.two, flexWrap: 'wrap' }}>
                <AppButton
                  label={copied ? '✓ کپی شد' : 'کپی پرامپت'}
                  variant="secondary"
                  onPress={() => {
                    void (async () => {
                      try {
                        await navigator.clipboard.writeText(MASTER_PROMPT);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2500);
                      } catch {
                        /* مرورگر بدون کلیپ‌بورد */
                      }
                    })();
                  }}
                />
                <AppButton
                  label="⬇ دانلود فایل (.md)"
                  variant="secondary"
                  onPress={() => downloadFile(masterPromptFilename(), MASTER_PROMPT, 'text/markdown;charset=utf-8')}
                />
              </View>
              <ScrollView style={[styles.promptBox, { borderColor: theme.border }]} nestedScrollEnabled>
                <ThemedText type="small" style={{ writingDirection: 'rtl', lineHeight: 20 }}>
                  {MASTER_PROMPT}
                </ThemedText>
              </ScrollView>
            </Card>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* پیش‌نمایش بزرگ فیش */}
      <Modal visible={preview !== null} animationType="fade" onRequestClose={() => setPreview(null)}>
        <SafeAreaView edges={['top', 'bottom']} style={[styles.modal, { backgroundColor: theme.background }]}>
          <View style={styles.header}>
            <ThemedText type="subtitle">عکس فیش</ThemedText>
            <AppButton label="بستن" variant="ghost" onPress={() => setPreview(null)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: Spacing.three }}>
            {preview ? <Image source={{ uri: preview }} style={styles.previewImg} resizeMode="contain" /> : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    left: Spacing.three,
    bottom: Spacing.five + 44,
    width: 46,
    height: 46,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
    zIndex: 40,
  },
  modal: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  receiptRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.three,
    padding: Spacing.two,
  },
  thumb: { width: 46, height: 46, borderRadius: Radius.two, backgroundColor: '#00000011' },
  promptBox: {
    borderWidth: 1,
    borderRadius: Radius.three,
    padding: Spacing.two,
    maxHeight: 320,
  },
  previewImg: { width: '100%', height: 520 },
});
