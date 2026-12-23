import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, GestureResponderEvent, Modal, Pressable, StyleProp,
  StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle, ColorValue,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { radius, shadow, space } from '../theme';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';

export function useRTL() {
  const i18n = useI18n();
  return { isRTL: i18n.isRTL, dir: i18n.dir, row: (i18n.isRTL ? 'row-reverse' : 'row') as 'row' | 'row-reverse' };
}

interface PressProps {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: (e: GestureResponderEvent) => void;
  onLongPress?: (e: GestureResponderEvent) => void;
  scale?: number;
  disabled?: boolean;
  delay?: number;
  accessibilityLabel?: string;
  testID?: string;
}

export function Press({ children, style, onPress, onLongPress, scale = 0.97, disabled, delay, accessibilityLabel, testID }: PressProps) {
  const scaleValue = useRef(new Animated.Value(1)).current;
  const down = (to: number) => Animated.timing(scaleValue, { toValue: to, duration: 110, useNativeDriver: true });
  return (
    <Pressable
      onPress={onPress} onLongPress={onLongPress} disabled={disabled} delayLongPress={delay}
      accessibilityLabel={accessibilityLabel} testID={testID}
      onPressIn={() => down(scale)} onPressOut={() => down(1)}
    >
      <Animated.View style={[style, { transform: [{ scale: scaleValue }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';

interface BtnProps {
  label: string; onPress: () => void; variant?: BtnVariant;
  icon?: keyof typeof Ionicons.glyphMap; disabled?: boolean; loading?: boolean;
  block?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}

export function Btn({ label, onPress, variant = 'primary', icon, disabled, loading, block, small, style, testID }: BtnProps) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  const bg: Record<BtnVariant, string> = { primary: theme.accent, secondary: theme.card, ghost: 'transparent', danger: theme.danger, soft: theme.accentSoft };
  const fg: Record<BtnVariant, string> = { primary: theme.onAccent, secondary: theme.text, ghost: theme.accent, danger: '#fff', soft: theme.accent };
  const border: Record<BtnVariant, string> = { primary: theme.accent, secondary: theme.borderStrong, ghost: 'transparent', danger: theme.danger, soft: 'transparent' };
  const height = small ? 34 : 44;
  return (
    <Press onPress={onPress} disabled={disabled || loading} testID={testID} style={[
      {
        backgroundColor: disabled ? theme.cardAlt : bg[variant],
        borderRadius: radius.md, paddingHorizontal: small ? space.md : space.lg, height,
        alignItems: 'center', justifyContent: 'center',
        flexDirection: isRTL ? 'row-reverse' : 'row', gap: space.sm,
        borderWidth: 1, borderColor: disabled ? theme.border : border[variant], opacity: disabled ? 0.55 : 1,
      },
      block && { flex: 1 },
      variant === 'primary' && !disabled && shadow(2, theme.isDark),
      style,
    ]}>
      {loading ? <ActivityIndicator color={fg[variant]} size="small" /> : (<>
        {icon ? <Ionicons name={icon} size={small ? 15 : 17} color={fg[variant]} /> : null}
        <Text style={{ color: disabled ? theme.text3 : fg[variant], fontSize: small ? 13.5 : 15, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
      </>)}
    </Press>
  );
}

interface IconBtnProps {
  icon: keyof typeof Ionicons.glyphMap; onPress: () => void; size?: number; color?: string;
  bg?: string; variant?: 'plain' | 'card' | 'soft'; accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>; testID?: string;
}

export function IconBtn({ icon, onPress, size = 20, color, bg, variant = 'plain', accessibilityLabel, style, testID }: IconBtnProps) {
  const { theme } = useApp();
  const bgMap = { plain: 'transparent', card: theme.card, soft: theme.cardAlt };
  return (
    <Press onPress={onPress} accessibilityLabel={accessibilityLabel} testID={testID} scale={0.92} style={[
      { width: size + 16, height: size + 16, borderRadius: (size + 16) / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: bg ?? bgMap[variant] },
      style,
    ]}>
      <Ionicons name={icon} size={size} color={color ?? theme.text2} />
    </Press>
  );
}

export function Card({ children, style, pad = space.lg }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  const { theme } = useApp();
  return (
    <View style={[{ backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: pad }, !theme.isDark && shadow(1, false), style]}>
      {children}
    </View>
  );
}

export function Chip({ label, active, onPress, icon, color, small, style }: {
  label: string; active?: boolean; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap;
  color?: string; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  const body = (
    <View style={[{
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 5,
      paddingHorizontal: small ? 10 : 13, paddingVertical: small ? 4 : 6, borderRadius: radius.pill,
      backgroundColor: active ? (color || theme.accent) : theme.cardAlt,
      borderWidth: 1, borderColor: active ? 'transparent' : theme.border,
    }, style]}>
      {icon ? <Ionicons name={icon} size={small ? 12 : 14} color={active ? '#fff' : color || theme.text2} /> : null}
      <Text style={{ color: active ? '#fff' : color || theme.text2, fontSize: small ? 11.5 : 13, fontWeight: active ? '600' : '500' }} numberOfLines={1}>{label}</Text>
    </View>
  );
  if (!onPress) return body;
  return <Press onPress={onPress} scale={0.94}>{body}</Press>;
}

export interface FieldProps extends TextInputProps {
  label?: string; icon?: keyof typeof Ionicons.glyphMap; error?: string; hint?: string;
  containerStyle?: StyleProp<ViewStyle>; right?: React.ReactNode;
}

export function Field({ label, icon, error, hint, containerStyle, right, style, ...rest }: FieldProps) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  const [focused, setFocused] = useState(false);
  return (
    <View style={containerStyle}>
      {label ? (
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 6, textAlign: isRTL ? 'right' : 'left' }}>
          {label}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: theme.card,
          borderWidth: 1,
          borderColor: error ? theme.danger : focused ? theme.accent : theme.border,
          borderRadius: radius.md,
          paddingHorizontal: space.md,
          height: 48,
        }}
      >
        {icon ? <Ionicons name={icon} size={17} color={focused ? theme.accent : theme.text3} /> : null}
        <TextInput
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          placeholderTextColor={theme.text3}
          style={[
            {
              flex: 1,
              color: theme.text,
              fontSize: 15,
              paddingVertical: 0,
              textAlign: isRTL ? 'right' as const : 'left' as const,
              writingDirection: isRTL ? 'rtl' as const : 'ltr' as const,
            },
            style,
          ]}
        />
        {right}
      </View>
      {error ? <Text style={{ color: theme.danger, fontSize: 12.5, marginTop: 5, textAlign: isRTL ? 'right' : 'left' }}>{error}</Text> : null}
      {!error && hint ? (
        <Text style={{ color: theme.text3, fontSize: 12, marginTop: 5, textAlign: isRTL ? 'right' : 'left' }}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  return (
    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, justifyContent: 'center', padding: space.xl }}>
      <ActivityIndicator color={theme.accent} />
      {label ? <Text style={{ color: theme.text2, fontSize: 14 }}>{label}</Text> : null}
    </View>
  );
}

export function EmptyState({ icon, title, subtitle, actionLabel, onAction }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string; actionLabel?: string; onAction?: () => void;
}) {
  const { theme } = useApp();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 44, paddingHorizontal: space.xxl }}>
      <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg }}>
        <Ionicons name={icon} size={28} color={theme.accent} />
      </View>
      <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {subtitle ? <Text style={{ color: theme.text3, fontSize: 13.5, textAlign: 'center', marginTop: 6, lineHeight: 20 }}>{subtitle}</Text> : null}
      {actionLabel && onAction ? <View style={{ marginTop: space.xl }}><Btn label={actionLabel} onPress={onAction} icon="add" /></View> : null}
    </View>
  );
}

export function SectionTitle({ title, action, onAction, style }: { title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  return (
    <View style={[{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md, paddingHorizontal: space.lg }, style]}>
      <Text style={{ color: theme.text, fontSize: 16.5, fontWeight: '700', letterSpacing: -0.2 }}>{title}</Text>
      {action && onAction ? (
        <Press onPress={onAction} scale={0.95}>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 3 }}>
            <Text style={{ color: theme.accent, fontSize: 13.5, fontWeight: '600' }}>{action}</Text>
            <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={14} color={theme.accent} />
          </View>
        </Press>
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, style }: {
  options: { value: T; label: string; icon?: keyof typeof Ionicons.glyphMap }[];
  value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  return (
    <View style={[{ flexDirection: isRTL ? 'row-reverse' : 'row', backgroundColor: theme.cardAlt, borderRadius: radius.md, padding: 3, gap: 2 }, style]}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Press key={opt.value} onPress={() => onChange(opt.value)} scale={0.96} style={{ flex: 1 }}>
            <View style={{
              alignItems: 'center', justifyContent: 'center', flexDirection: isRTL ? 'row-reverse' : 'row', gap: 5,
              paddingVertical: 7, borderRadius: 9, backgroundColor: active ? theme.card : 'transparent', ...shadow(1, theme.isDark),
            }}>
              {opt.icon ? <Ionicons name={opt.icon} size={13} color={active ? theme.accent : theme.text3} /> : null}
              <Text style={{ color: active ? theme.text : theme.text3, fontSize: 13, fontWeight: active ? '600' : '500' }} numberOfLines={1}>{opt.label}</Text>
            </View>
          </Press>
        );
      })}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children, maxHeight = '86%', footer }: {
  visible: boolean; onClose: () => void; title?: string; children: React.ReactNode;
  maxHeight?: number | string; footer?: React.ReactNode;
}) {
  const { theme, i18n } = useApp();
  const [anim] = useState(new Animated.Value(0));
  useEffect(() => { Animated.timing(anim, { toValue: visible ? 1 : 0, duration: 230, useNativeDriver: true }).start(); }, [visible, anim]);
  const isRTL = i18n.isRTL;
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: theme.overlay }]} onPress={onClose} />
      <Animated.View style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: theme.bgSoft,
        borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 8, paddingBottom: 18, maxHeight,
        ...shadow(4, theme.isDark),
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [600, 0] }) }],
      }}>
        <View style={{ alignItems: 'center', marginBottom: 6 }}>
          <View style={{ width: 40, height: 4.5, borderRadius: 4, backgroundColor: theme.borderStrong }} />
        </View>
        {title ? (
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700', flex: 1 }} numberOfLines={1}>{title}</Text>
            <IconBtn icon="close" onPress={onClose} size={19} accessibilityLabel="close" />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: space.lg }}>{children}</View>
        {footer ? <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>{footer}</View> : null}
      </Animated.View>
    </Modal>
  );
}

export function ToastHost() {
  const { theme, toasts, dismissToast } = useApp();
  const { isRTL } = useRTL();
  return (
    <View style={{ position: 'absolute', top: 54, left: space.lg, right: space.lg, gap: 8, zIndex: 999 }} pointerEvents="box-none">
      {toasts.map((toast) => (
        <AnimatedToast key={toast.id} toast={toast} onDone={() => dismissToast(toast.id)} theme={theme} isRTL={isRTL} />
      ))}
    </View>
  );
}

function AnimatedToast({ toast, onDone, theme, isRTL }: {
  toast: { message: string; kind?: 'info' | 'error' | 'success'; action?: { label: string; run: () => void } };
  onDone: () => void; theme: import('../theme').Theme; isRTL: boolean;
}) {
  const [a] = useState(new Animated.Value(0));
  useEffect(() => { Animated.timing(a, { toValue: 1, duration: 200, useNativeDriver: true }).start(); }, [a]);
  const color = toast.kind === 'error' ? theme.danger : toast.kind === 'success' ? theme.success : theme.text;
  const icon = toast.kind === 'error' ? 'alert-circle' : toast.kind === 'success' ? 'checkmark-circle' : 'information-circle';
  return (
    <Animated.View style={{
      opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }],
      backgroundColor: theme.cardSolid, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: space.md,
      borderWidth: 1, borderColor: theme.border, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10,
      ...shadow(3, theme.isDark),
    }}>
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={19} color={color} />
      <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '500', flex: 1 }} numberOfLines={3}>{toast.message}</Text>
      {toast.action ? (
        <Press onPress={() => { toast.action?.run(); onDone(); }} scale={0.94}>
          <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 13.5 }}>{toast.action.label}</Text>
        </Press>
      ) : null}
    </Animated.View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { theme } = useApp();
  return <View style={{ height: 1, backgroundColor: theme.border, marginVertical: space.sm, marginHorizontal: inset }} />;
}

export function Badge({ children, color, bg }: { children: React.ReactNode; color?: ColorValue; bg?: ColorValue }) {
  const { theme } = useApp();
  return (
    <View style={{ backgroundColor: bg ?? theme.accentSoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, minWidth: 20, alignItems: 'center' }}>
      <Text style={{ color: color ?? theme.accent, fontSize: 11, fontWeight: '700' }}>{children}</Text>
    </View>
  );
}

export function Avatar({ name, color, size = 36 }: { name: string; color: string; size?: number }) {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  const text = parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : (parts[0]?.slice(0, 2) || '?').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{text}</Text>
    </View>
  );
}

export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { theme } = useApp();
  return <View style={[{ flex: 1, backgroundColor: theme.bg }, style]}>{children}</View>;
}

export { Ionicons };
