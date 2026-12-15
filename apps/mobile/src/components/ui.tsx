import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useAppStore } from '../store/useAppStore';
import { getPalette, ThemePalette } from '../constants/theme';
import { VaultItem } from '../types/vault';
import { formatItemSubtitle } from '../lib/vault/vaultData';
import {
  ChevronRight,
  CreditCard,
  FileText,
  KeyRound,
  Star,
  UserCheck,
} from 'lucide-react-native';

export function useThemePalette(): ThemePalette {
  const mode = useAppStore((s) => s.settings.theme);
  return getPalette(mode);
}

export function BrandCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const palette = useThemePalette();
  return (
    <View
      style={[
        {
          backgroundColor: palette.surface,
          borderColor: palette.cardBorder,
          borderWidth: 1,
          borderRadius: 16,
          padding: 16,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function BrandButton({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityLabel,
  accessibilityHint,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const palette = useThemePalette();
  const isDisabled = disabled || loading;

  const bg =
    variant === 'primary'
      ? palette.primary
      : variant === 'danger'
        ? palette.dangerSoft
        : variant === 'secondary'
          ? palette.surfaceAlt
          : 'transparent';

  const borderColor =
    variant === 'danger'
      ? palette.danger
      : variant === 'secondary'
        ? palette.cardBorder
        : 'transparent';

  const fg =
    variant === 'primary'
      ? palette.onPrimary
      : variant === 'danger'
        ? palette.danger
        : palette.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === 'secondary' || variant === 'danger' ? 1 : 0,
          opacity: isDisabled ? 0.55 : pressed ? 0.84 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function BrandInput({
  label,
  error,
  rightElement,
  ...props
}: TextInputProps & {
  label: string;
  error?: string;
  rightElement?: React.ReactNode;
}) {
  const palette = useThemePalette();
  return (
    <View style={styles.inputGroup}>
      <Text style={[styles.inputLabel, { color: palette.textMuted }]}>{label}</Text>
      <View
        style={[
          styles.inputBox,
          {
            backgroundColor: palette.inputBg,
            borderColor: error ? palette.danger : palette.inputBorder,
          },
        ]}
      >
        <TextInput
          placeholderTextColor={palette.textSubtle}
          accessibilityLabel={props.accessibilityLabel || label}
          {...props}
          style={[styles.inputField, { color: palette.text }, props.style]}
        />
        {rightElement}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.errorText, { color: palette.danger }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  const palette = useThemePalette();
  return (
    <View style={styles.headerRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.headerTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.headerSubtitle, { color: palette.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function StrengthBar({
  score,
  label,
}: {
  score: number;
  label: string;
}) {
  const palette = useThemePalette();
  const color =
    score >= 85
      ? palette.primary
      : score >= 65
        ? '#38BDF8'
        : score >= 40
          ? palette.warning
          : palette.danger;

  return (
    <View style={{ marginVertical: 8 }}>
      <View style={styles.strengthTop}>
        <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '600' }}>
          Strength: <Text style={{ color }}>{label}</Text>
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>{score}/100</Text>
      </View>
      <View style={[styles.strengthTrack, { backgroundColor: palette.surfaceAlt }]}>
        <View
          style={[
            styles.strengthFill,
            { width: `${Math.max(4, Math.min(100, score))}%`, backgroundColor: color },
          ]}
        />
      </View>
    </View>
  );
}

export function VaultItemRow({
  item,
  onPress,
}: {
  item: VaultItem;
  onPress: () => void;
}) {
  const palette = useThemePalette();

  const renderIcon = () => {
    const color =
      item.type === 'login'
        ? palette.primary
        : item.type === 'note'
          ? palette.accentViolet
          : item.type === 'card'
            ? palette.warning
            : '#38BDF8';
    if (item.type === 'note') return <FileText size={18} color={color} />;
    if (item.type === 'card') return <CreditCard size={18} color={color} />;
    if (item.type === 'identity') return <UserCheck size={18} color={color} />;
    return <KeyRound size={18} color={color} />;
  };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.type}, ${formatItemSubtitle(item)}`}
      style={({ pressed }) => [
        styles.itemRow,
        {
          backgroundColor: palette.surface,
          borderColor: palette.cardBorder,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.itemIcon, { backgroundColor: palette.surfaceAlt }]}>
        {renderIcon()}
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.itemTitleRow}>
          <Text style={[styles.itemTitle, { color: palette.text }]} numberOfLines={1}>
            {item.title}
          </Text>
          {item.favorite ? <Star size={14} color={palette.warning} fill={palette.warning} /> : null}
        </View>
        <Text style={[styles.itemSub, { color: palette.textMuted }]} numberOfLines={1}>
          {formatItemSubtitle(item)}
        </Text>
      </View>
      <ChevronRight size={18} color={palette.textSubtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 12,
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  inputField: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
  },
  errorText: {
    fontSize: 12,
    marginTop: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 12,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 3,
  },
  strengthTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  strengthTrack: {
    height: 7,
    borderRadius: 99,
    overflow: 'hidden',
  },
  strengthFill: {
    height: '100%',
    borderRadius: 99,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
    gap: 12,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  itemSub: {
    fontSize: 13,
    marginTop: 2,
  },
});

