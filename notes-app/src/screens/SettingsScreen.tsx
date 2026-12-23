import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { generate, GeminiError } from '../lib/gemini';
import { SUPABASE_SQL, hasCreds } from '../lib/supabase';
import { maskSecret } from '../lib/secrets';
import { buildBackup, exportBackup, pickTextFile } from '../lib/exporters';
import { formatDateTime } from '../lib/util';
import { radius, space } from '../theme';
import { Avatar, Btn, Chip, Field, IconBtn, Press, Sheet, Segmented, useRTL } from '../components/ui';

type P = { navigation: any };

function Row({ icon, label, value, onPress, danger, sub }: { icon: keyof typeof Ionicons.glyphMap; label: string; value?: string; onPress?: () => void; danger?: boolean; sub?: string }) {
  const { theme } = useApp();
  const { isRTL } = useI18n();
  return (
    <Press onPress={onPress} scale={onPress ? 0.985 : 1} disabled={!onPress}>
      <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: space.lg, backgroundColor: theme.card, borderBottomWidth: 1, borderBottomColor: theme.border }}>
        <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: danger ? theme.dangerSoft : theme.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={15} color={danger ? theme.danger : theme.text2} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ color: danger ? theme.danger : theme.text, fontSize: 14.5, fontWeight: '600', textAlign: isRTL ? 'right' : 'left' }}>{label}</Text>
          {sub ? <Text style={{ color: theme.text3, fontSize: 11.5, textAlign: isRTL ? 'right' : 'left' }} numberOfLines={2}>{sub}</Text> : null}
        </View>
        {value ? <Text style={{ color: theme.text3, fontSize: 13, flex: 2, textAlign: isRTL ? 'left' : 'right' }} numberOfLines={1}>{value}</Text> : null}
        {onPress ? <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={15} color={theme.text3} /> : null}
      </View>
    </Press>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { theme } = useApp();
  const { isRTL } = useI18n();
  return (
    <View style={{ marginBottom: space.lg, gap: 8, paddingHorizontal: space.lg }}>
      <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', paddingHorizontal: 0, textAlign: isRTL ? 'right' : 'left' }}>{title}</Text>
      <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, overflow: 'hidden', backgroundColor: theme.card }}>{children}</View>
    </View>
  );
}

export function SettingsScreen({ navigation }: P) {
  const app = useApp();
  const { user, settings, setSettings, setLanguage, setThemeMode, data, sync, online, pendingCount, runSync, toast, updateProfile, signOut, clearAllData, importBackup } = app;
  const { t, isRTL, lang } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [showProfile, setShowProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.name || '');
  const [keyDraft, setKeyDraft] = useState('');
  const [modelDraft, setModelDraft] = useState(settings.geminiModel);
  const [urlDraft, setUrlDraft] = useState(settings.supabaseUrl);
  const [anonDraft, setAnonDraft] = useState(settings.supabaseAnonKey);
  const [testing, setTesting] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [showClear, setShowClear] = useState(false);
  const [showSignout, setShowSignout] = useState(false);

  useEffect(() => { setNameDraft(user?.name || ''); }, [user?.name]);
  useEffect(() => { setUrlDraft(settings.supabaseUrl); setAnonDraft(settings.supabaseAnonKey); setModelDraft(settings.geminiModel); }, [settings.supabaseUrl, settings.supabaseAnonKey, settings.geminiModel]);

  const saveKey = () => {
    app.setSettings({ geminiKey: keyDraft.trim() });
    toast(t('keySaved'), 'success');
    setKeyDraft('');
  };

  const testKey = async () => {
    setTesting(true);
    try {
      await generate({ apiKey: settings.geminiKey, model: settings.geminiModel || undefined, user: 'Reply with the word OK only.' });
      toast(t('testOk'), 'success');
    } catch (e) {
      const msg = e instanceof GeminiError ? (e.kind === 'key' ? t('aiKeyInvalid') : e.kind === 'quota' ? t('aiQuota') : e.message) : t('testFail');
      toast(msg, 'error');
    } finally { setTesting(false); }
  };

  const syncLabel = () => {
    if (!hasCreds({ url: settings.supabaseUrl, anonKey: settings.supabaseAnonKey })) return t('syncNotConfigured');
    if (sync.status === 'syncing') return '…';
    if (sync.status === 'offline') return t('syncOffline', { n: pendingCount });
    if (sync.status === 'error') return sync.message;
    if (sync.status === 'synced') return `${t('lastSync')}: ${formatDateTime(sync.at, lang)}`;
    if (settings.lastSyncAt) return `${t('lastSync')}: ${formatDateTime(settings.lastSyncAt, lang)}`;
    return t('neverSynced');
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 14, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={user?.name || 'A'} color="#D93036" size={44} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800' }} numberOfLines={1}>{user?.name}</Text>
          <Text style={{ color: theme.text3, fontSize: 12.5 }} numberOfLines={1}>{user?.email}</Text>
        </View>
        <IconBtn icon="create" size={18} onPress={() => setShowProfile(true)} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 130 }} showsVerticalScrollIndicator={false}>
        <Group title={t('appearance')}>
          <Row icon="moon" label={t('theme')} value={t(settings.theme)} onPress={() => {
            const order = ['system', 'light', 'dark'] as const;
            const idx = order.indexOf(settings.theme);
            setThemeMode(order[(idx + 1) % 3]);
          }} />
          <Row icon="language" label={t('language')} value={settings.lang === 'ar' ? 'العربية' : 'English'} onPress={() => setLanguage(settings.lang === 'ar' ? 'en' : 'ar')} />
          <Row icon="text" label={t('fontSize')} value={`${settings.fontSize}`} onPress={() => setSettings({ fontSize: settings.fontSize >= 20 ? 14 : settings.fontSize + 1 })} />
        </Group>

        <Group title={t('aiSection')}>
          <Row icon="key" label={t('geminiKey')} value={settings.geminiKey ? maskSecret(settings.geminiKey) : t('none')} onPress={() => {}} sub={t('geminiKeyHint')} />
          <View style={{ paddingHorizontal: space.lg, paddingVertical: 12, backgroundColor: theme.card, gap: 9, borderBottomWidth: 1, borderBottomColor: theme.border }}>
            <Field value={keyDraft} onChangeText={setKeyDraft} placeholder={settings.geminiKey ? maskSecret(settings.geminiKey) : 'AIza…'} autoCapitalize="none" autoCorrect={false} />
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 9 }}>
              <Btn label={t('save')} small icon="checkmark" onPress={saveKey} block />
              <Btn label={t('testConnection')} small variant="secondary" icon="flash" loading={testing} onPress={testKey} block disabled={!settings.geminiKey} />
            </View>
            <Field label={t('geminiModel')} value={modelDraft} onChangeText={setModelDraft} placeholder="gemini-2.5-flash" autoCapitalize="none" onEndEditing={() => setSettings({ geminiModel: modelDraft.trim() })} />
            <Press onPress={() => Linking.openURL('https://aistudio.google.com/app/apikey').catch(() => undefined)} scale={0.97}>
              <Text style={{ color: theme.accent, fontSize: 12.5, fontWeight: '600' }}>{t('getApiKey')} ↗</Text>
            </Press>
          </View>
        </Group>

        <Group title={t('syncSection')}>
          <View style={{ paddingHorizontal: space.lg, paddingVertical: 12, backgroundColor: theme.card, gap: 9, borderBottomWidth: 1, borderBottomColor: theme.border }}>
            <Field label={t('supabaseUrl')} value={urlDraft} onChangeText={setUrlDraft} placeholder="https://xxxx.supabase.co" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Field label={t('supabaseAnon')} value={anonDraft} onChangeText={setAnonDraft} placeholder="eyJhbGciOiSJ..." autoCapitalize="none" autoCorrect={false} />
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 9 }}>
              <Btn label={t('saveConfig')} small icon="checkmark" onPress={() => { setSettings({ supabaseUrl: urlDraft.trim(), supabaseAnonKey: anonDraft.trim() }); toast(t('save'), 'success'); }} block />
              <Btn label={t('syncNow')} small variant="secondary" icon="sync" onPress={() => runSync()} block />
            </View>
            <Press onPress={() => setShowSql(true)} scale={0.98}>
              <Text style={{ color: theme.accent, fontSize: 12.5, fontWeight: '600' }}>{t('sqlTitle')}</Text>
            </Press>
          </View>
          <Row icon={online ? 'cloud-done' : 'cloud-offline'} label={hasCreds({ url: settings.supabaseUrl, anonKey: settings.supabaseAnonKey }) ? (user?.remote ? t('syncSignedIn') : t('syncNow')) : t('syncNotConfigured')} sub={syncLabel()} onPress={() => runSync()} />
        </Group>

        <Group title={t('dataManagement')}>
          <Row icon="download" label={t('exportBackup')} onPress={async () => {
            const res = await exportBackup(buildBackup(Object.values(data.notes), Object.values(data.folders), Object.values(data.tasks)));
            toast(res.message, res.ok ? 'success' : 'error');
          }} />
          <Row icon="upload" label={t('importBackup')} onPress={async () => {
            const file = await pickTextFile();
            if (!file) return;
            try {
              const parsed = JSON.parse(file.text);
              const n = importBackup(parsed);
              if (!n) throw new Error('empty');
              toast(t('backupImported', { n }), 'success');
            } catch {
              const { textToBlocks } = require('../lib/exporters');
              const note = app.createNote({ title: file.name, blocks: textToBlocks(file.text) });
              navigation.navigate('Editor', { noteId: note.id });
            }
          }} />
          <Row icon="trash" label={t('clearData')} danger onPress={() => setShowClear(true)} />
        </Group>

        <Group title={t('about')}>
          <Row icon="information-circle" label={t('version')} value="1.0.0" />
          <Row icon="sparkles" label="ASG Notes" sub={t('tagline')} />
        </Group>

        <View style={{ paddingHorizontal: space.lg, marginBottom: 30 }}>
          <Btn label={t('signOut')} variant="danger" icon="log-out" onPress={() => setShowSignout(true)} block />
        </View>
      </ScrollView>

      <Sheet visible={showProfile} onClose={() => setShowProfile(false)} title={t('editProfile')}>
        <Field label={t('yourName')} value={nameDraft} onChangeText={setNameDraft} />
        <View style={{ height: 14 }} />
        <Btn label={t('save')} icon="checkmark" onPress={async () => { await updateProfile(nameDraft); toast(t('profileSaved'), 'success'); setShowProfile(false); }} />
      </Sheet>

      <Sheet visible={showSql} onClose={() => setShowSql(false)} title={t('sqlTitle')}>
        <View style={{ backgroundColor: theme.codeBg, borderRadius: radius.md, padding: space.md, maxHeight: 260 }}>
          <Text style={{ color: theme.codeText, fontSize: 11.5, fontFamily: 'monospace' }}>{SUPABASE_SQL}</Text>
        </View>
        <View style={{ height: 12 }} />
        <Btn label={t('copySql')} icon="copy" onPress={async () => { await Clipboard.setStringAsync(SUPABASE_SQL); toast(t('copied'), 'success'); }} />
      </Sheet>

      <Sheet visible={showClear} onClose={() => setShowClear(false)} title={t('clearData')}>
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 21, marginBottom: 16, textAlign: isRTL ? 'right' : 'left' }}>{t('clearDataConfirm')}</Text>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
          <Btn label={t('cancel')} variant="secondary" onPress={() => setShowClear(false)} block />
          <Btn label={t('delete')} variant="danger" onPress={async () => { await clearAllData(); toast(t('dataCleared'), 'success'); setShowClear(false); }} block />
        </View>
      </Sheet>

      <Sheet visible={showSignout} onClose={() => setShowSignout(false)} title={t('signOut')}>
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 21, marginBottom: 16, textAlign: isRTL ? 'right' : 'left' }}>{t('signOutConfirm')}</Text>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
          <Btn label={t('cancel')} variant="secondary" onPress={() => setShowSignout(false)} block />
          <Btn label={t('signOut')} variant="danger" onPress={async () => { await signOut(); setShowSignout(false); }} block />
        </View>
      </Sheet>
    </View>
  );
}
