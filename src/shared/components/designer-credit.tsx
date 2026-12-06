/** امضای طراح اپلیکیشن — گوشهٔ راست پایین صفحهٔ اصلی */

import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/shared/components/themed-text';
import { Spacing } from '@/theme/theme';

export function DesignerCredit() {
  return (
    <View style={styles.wrap} accessibilityRole="text">
      <ThemedText type="small" themeColor="textSecondary">
        طراح اپلیکیشن : محسن نقی پور
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'flex-start',
    marginTop: Spacing.four,
    paddingTop: Spacing.two,
  },
});
