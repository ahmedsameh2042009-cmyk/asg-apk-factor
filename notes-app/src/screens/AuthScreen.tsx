import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { radius, space } from '../theme';
import { Btn, Field, Press, useRTL } from '../components/ui';

export function AuthScreen() {
  const { signUp, signIn, setLanguage } = useApp();
  const { t, isRTL, lang } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (mode === 'signup') {
      if (!name.trim()) return setError(t('nameRequired'));
      if (!email.trim()) return setError(t('emailRequired'));
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError(t('emailInvalid'));
      if (password.length < 6) return setError(t('passwordShort'));
      if (password !== confirm) return setError(t('passwordMismatch'));
    } else {
      if (!email.trim()) return setError(t('emailRequired'));
      if (!password) return setError(t('passwordShort'));
    }
    setBusy(true);
    const res = mode === 'signup'
      ? await signUp(name.trim(), email.trim(), password)
      : await signIn(email.trim(), password);
    setBusy(false);
    if (!res.ok) setError(res.error || t('error'));
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 30, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', paddingHorizontal: space.lg, marginBottom: 30 }}>
          <View style={{
            width: 68, height: 68, borderRadius: 20, backgroundColor: theme.accent,
            alignItems: 'center', justifyContent: 'center', marginBottom: 16,
            shadowColor: '#D93036', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8,
          }}>
            <Ionicons name="create" size={30} color="#fff" />
          </View>
          <Text style={{ color: theme.text, fontSize: 27, fontWeight: '800', letterSpacing: -0.5 }}>ASG Notes</Text>
          <Text style={{ color: theme.text3, fontSize: 13.5, marginTop: 4 }}>{t('tagline')}</Text>
          <Press onPress={() => setLanguage(lang === 'ar' ? 'en' : 'ar')} scale={0.95}>
            <View style={{ marginTop: 12, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 5, backgroundColor: theme.card, borderRadius: radius.pill, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 11, paddingVertical: 5 }}>
              <Ionicons name="globe" size={13} color={theme.text2} />
              <Text style={{ color: theme.text2, fontSize: 12.5, fontWeight: '600' }}>{lang === 'ar' ? 'English' : 'العربية'}</Text>
            </View>
          </Press>
        </View>

        <View style={{ paddingHorizontal: space.xl, gap: 14 }}>
          <View>
            <Text style={{ color: theme.text, fontSize: 23, fontWeight: '800', letterSpacing: -0.4, textAlign: isRTL ? 'right' : 'left' }}>
              {mode === 'signin' ? t('welcomeBack') : t('createAccount')}
            </Text>
            <Text style={{ color: theme.text3, fontSize: 13.5, marginTop: 4, textAlign: isRTL ? 'right' : 'left' }}>
              {mode === 'signin' ? t('authSub') : t('signupSub')}
            </Text>
          </View>

          {mode === 'signup' ? (
            <Field label={t('fullName')} icon="person" value={name} onChangeText={setName} autoCapitalize="words" returnKeyType="next" />
          ) : null}
          <Field label={t('email')} icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} returnKeyType="next" />
          <Field label={t('password')} icon="lock-closed" value={password} onChangeText={setPassword} secureTextEntry returnKeyType={mode === 'signup' ? 'next' : 'done'} onSubmitEditing={mode === 'signin' ? submit : undefined} />
          {mode === 'signup' ? (
            <Field label={t('confirmPassword')} icon="shield-checkmark" value={confirm} onChangeText={setConfirm} secureTextEntry returnKeyType="done" onSubmitEditing={submit} />
          ) : null}

          {error ? (
            <View style={{ backgroundColor: theme.dangerSoft, borderRadius: radius.md, padding: 12, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8, alignItems: 'center' }}>
              <Ionicons name="alert-circle" size={16} color={theme.danger} />
              <Text style={{ color: theme.danger, fontSize: 13, flex: 1, textAlign: isRTL ? 'right' : 'left' }}>{error}</Text>
            </View>
          ) : null}

          <Btn label={mode === 'signin' ? t('signIn') : t('signUp')} onPress={submit} loading={busy} icon={mode === 'signin' ? 'log-in' : 'person-add'} testID="auth-submit" />

          <Press onPress={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(null); }} scale={0.98}>
            <View style={{ alignItems: 'center', paddingVertical: 8 }}>
              <Text style={{ color: theme.text3, fontSize: 13.5, textAlign: 'center' }}>
                {mode === 'signin' ? t('noAccount') : t('haveAccount')}{' '}
                <Text style={{ color: theme.accent, fontWeight: '700' }}>{mode === 'signin' ? t('signUp') : t('signIn')}</Text>
              </Text>
            </View>
          </Press>

          <View style={{ marginTop: 10, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.lg, gap: 8 }}>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="cloud-offline" size={15} color={theme.text2} />
              <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '700', flex: 1 }}>{t('localModeTitle')}</Text>
            </View>
            <Text style={{ color: theme.text3, fontSize: 12.5, lineHeight: 19, textAlign: isRTL ? 'right' : 'left' }}>{t('localModeBody')}</Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
