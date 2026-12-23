import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Linking } from 'react-native';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { radius, space } from '../theme';
import { Btn, IconBtn } from '../components/ui';
import { AIPanel } from '../components/AIPanel';

type P = { navigation: any };

export function AIScreen({ navigation }: P) {
  const { data, settings, toast, createTask, t: _t } = useApp();
  const { t, isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const notes = Object.values(data.notes).filter((n) => !n.trashed);
  const hasKey = !!settings.geminiKey;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 14, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <View style={{
          width: 38, height: 38, borderRadius: 12, backgroundColor: theme.accent,
          alignItems: 'center', justifyContent: 'center',
        }}>
          <Ionicons name="sparkles" size={19} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}>{t('aiTitle')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{t('aiSubtitle')}</Text>
        </View>
        <IconBtn icon="settings-outline" size={19} onPress={() => navigation.navigate('SettingsTab')} />
      </View>

      {!hasKey ? (
        <View style={{ marginHorizontal: space.lg, marginBottom: 14, backgroundColor: theme.accentSoft, borderRadius: radius.lg, padding: space.lg, gap: 10, borderWidth: 1, borderColor: theme.accent + '44' }}>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="key" size={17} color={theme.accent} />
            <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '700', flex: 1 }}>{t('aiNeedKey')}</Text>
          </View>
          <Text style={{ color: theme.text2, fontSize: 12.5, lineHeight: 19, textAlign: isRTL ? 'right' : 'left' }}>{t('geminiKeyHint')}</Text>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
            <Btn label={t('aiSetup')} icon="key" small onPress={() => navigation.navigate('SettingsTab')} />
            <Btn label={t('getApiKey')} variant="ghost" small onPress={() => Linking.openURL('https://aistudio.google.com/app/apikey').catch(() => undefined)} />
          </View>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={{ color: theme.text3, fontSize: 12.5, marginBottom: 14, textAlign: isRTL ? 'right' : 'left' }}>{t('aiUsageTip')}</Text>
        <AIPanel
          notes={notes}
          onApplyTitle={() => undefined}
          onCreateTasks={(items) => {
            for (const item of items) createTask(item);
            toast(t('aiTasksCreated', { n: items.length }), 'success');
          }}
        />
      </ScrollView>
    </View>
  );
}
