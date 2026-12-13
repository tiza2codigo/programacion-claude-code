/** Piezas pequeñas que comparten las pantallas del móvil. Ningún texto es literal (D19). */
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { tagLabel, type Tag } from '@recetario/client';
import { useI18n } from '../i18n.tsx';

/** Tiempos máximos que se pueden elegir en el catálogo y en el plan (los mismos que en la web). */
export const MAX_MINUTES_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

export const colors = {
  text: '#1f2933',
  muted: '#52606d',
  border: '#cbd2d9',
  accent: '#2f6f4f',
  accentSoft: '#e3f1e8',
  danger: '#a61b1b',
  dangerSoft: '#fdecec',
  surface: '#ffffff',
  background: '#f5f7fa',
};

export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function Heading({ children, level = 1 }: { children: ReactNode; level?: 1 | 2 | 3 }) {
  return (
    <Text accessibilityRole="header" style={[styles.heading, styles[`h${level}`]]}>
      {children}
    </Text>
  );
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function Section({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <View style={styles.section} accessibilityLabel={label}>
      {children}
    </View>
  );
}

export function Card({
  children,
  label,
  style,
}: {
  children: ReactNode;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityLabel={label} style={[styles.card, style]}>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'link';
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole={variant === 'link' ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, variant !== 'primary' && styles.buttonTextAlt]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Opción que se marca y desmarca (etiquetas, preferencias). */
export function Chip({
  label,
  selected,
  onPress,
  role = 'checkbox',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  role?: 'checkbox' | 'radio';
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chipRow}>
      {children}
    </View>
  );
}

/** Tiempo máximo: «Sin límite» o uno de `MAX_MINUTES_OPTIONS`. */
export function MaxMinutesPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (minutes: number | null) => void;
}) {
  const { t } = useI18n();
  return (
    <View>
      <Body muted>{label}</Body>
      <ChipRow label={label}>
        <Chip
          role="radio"
          label={t('common.noLimit')}
          selected={value === null}
          onPress={() => onChange(null)}
        />
        {MAX_MINUTES_OPTIONS.map((minutes) => (
          <Chip
            key={minutes}
            role="radio"
            label={t('common.minutes', { minutes })}
            selected={value === minutes}
            onPress={() => onChange(minutes)}
          />
        ))}
      </ChipRow>
    </View>
  );
}

export function TagList({ tags }: { tags: readonly Tag[] }) {
  const { language } = useI18n();
  if (tags.length === 0) return null;
  return (
    <View style={styles.tags}>
      {tags.map((tag) => (
        <Text key={tag} style={styles.tag}>
          {tagLabel(language, tag)}
        </Text>
      ))}
    </View>
  );
}

/** Aviso que el lector de pantalla anuncia al aparecer. */
export function Notice({
  children,
  tone = 'status',
}: {
  children: ReactNode;
  tone?: 'status' | 'alert';
}) {
  return (
    <View
      accessibilityRole={tone === 'alert' ? 'alert' : 'summary'}
      accessibilityLiveRegion={tone === 'alert' ? 'assertive' : 'polite'}
      style={[styles.notice, tone === 'alert' && styles.noticeAlert]}
    >
      <Text style={styles.body}>{children}</Text>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  const text = label ?? t('common.loading');
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={text} style={styles.loading}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <View style={styles.section}>
      <Notice tone="alert">{t('common.error')}</Notice>
      <Button variant="secondary" label={t('common.retry')} onPress={onRetry} />
    </View>
  );
}

/** Control de raciones con −/+ (CA-02.4, CA-06.7). */
export function ServingsControl({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  onChange: (servings: number) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <View accessibilityLabel={label} style={styles.servings}>
      <Text style={styles.body}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.servingsLess')}
        accessibilityState={{ disabled: disabled || value <= 1 }}
        disabled={disabled || value <= 1}
        onPress={() => onChange(value - 1)}
        style={[styles.stepper, (disabled || value <= 1) && styles.disabled]}
      >
        <Text style={styles.stepperText}>−</Text>
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.servingsValue}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.servingsMore')}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => onChange(value + 1)}
        style={[styles.stepper, disabled && styles.disabled]}
      >
        <Text style={styles.stepperText}>+</Text>
      </Pressable>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: { padding: 16, gap: 12, paddingBottom: 48 },
  heading: { color: colors.text, fontWeight: '700' },
  h1: { fontSize: 24 },
  h2: { fontSize: 19, marginTop: 8 },
  h3: { fontSize: 16 },
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted },
  section: { gap: 8 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  button: {
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  primary: { backgroundColor: colors.accent },
  secondary: { borderColor: colors.accent, borderWidth: 1, backgroundColor: colors.surface },
  link: { paddingHorizontal: 0, paddingVertical: 4 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  buttonTextAlt: { color: colors.accent },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextSelected: { color: colors.accent, fontWeight: '600' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    backgroundColor: colors.accentSoft,
    color: colors.accent,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 13,
    overflow: 'hidden',
  },
  notice: { backgroundColor: colors.accentSoft, borderRadius: 8, padding: 12 },
  noticeAlert: { backgroundColor: colors.dangerSoft },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  servings: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  servingsValue: { fontSize: 18, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  input: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  badge: { fontWeight: '700', color: colors.accent },
  badgeMissing: { fontWeight: '700', color: colors.danger },
});
