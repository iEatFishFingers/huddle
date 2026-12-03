import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../ui/Icon';
import { colors, MAX_CONTENT_WIDTH, radius, space } from '../ui/theme';
import { Cover } from './library/Cover';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Optional header: cover + title + subtitle. */
  header?: { title: string; subtitle?: string; coverUri?: string | null };
  children: ReactNode;
};

export function BottomSheet({ visible, onClose, header, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.grabber} />
          {header && (
            <View style={styles.header}>
              <Cover uri={header.coverUri} label={header.title} size={48} />
              <View style={styles.headerText}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {header.title}
                </Text>
                {!!header.subtitle && (
                  <Text style={styles.headerSub} numberOfLines={1}>
                    {header.subtitle}
                  </Text>
                )}
              </View>
            </View>
          )}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function SheetItem({ icon, label, onPress, destructive }: { icon: IconName; label: string; onPress: () => void; destructive?: boolean }) {
  const color = destructive ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
    >
      <Icon name={icon} size={22} color={destructive ? colors.danger : colors.textDim} />
      <Text style={[styles.itemLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: space.sm,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.track, marginVertical: space.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    marginBottom: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerText: { flex: 1, minWidth: 0 },
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  headerSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  item: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.md, borderRadius: radius.md },
  itemPressed: { backgroundColor: colors.surfacePressed },
  itemLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
});
