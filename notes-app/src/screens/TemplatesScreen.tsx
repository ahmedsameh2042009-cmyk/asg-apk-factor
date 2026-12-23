import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { instantiateBuiltinTemplates } from '../lib/templates';
import { noteStats, newNote } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Btn, EmptyState, IconBtn, Press, Sheet, useRTL } from '../components/ui';

type P = { navigation: any };

export function TemplatesScreen({ navigation }: P) {
  const { data, createNote, deleteTemplate, toast, settings } = useApp();
  const { t, lang, isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [previewId, setPreviewId] = useState<string | null>(null);

  const builtins = useMemo(() => instantiateBuiltinTemplates(lang), [lang]);
  const custom = useMemo(() => Object.values(data.templates).sort((a, b) => b.createdAt - a.createdAt), [data.templates]);
  const all = [...custom, ...builtins];
  const preview = previewId ? all.find((x) => x.id === previewId) : null;

  const use = (templateId: string) => {
    const tpl = all.find((x) => x.id === templateId);
    if (!tpl) return;
    const note = createNote({
      title: tpl.name,
      blocks: tpl.blocks.map((b) => ({ ...b, id: newNote().id + Math.random().toString(36).slice(2, 6) })),
      tags: [],
    });
    navigation.navigate('Editor', { noteId: note.id });
  };

  const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={{ marginBottom: space.lg }}>
      <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 9, paddingHorizontal: space.lg }}>{title}</Text>
      {children}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}>{t('templatesTitle')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{t('templatesSub')}</Text>
        </View>
      </View>

      {all.length ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
          {custom.length ? (
            <Group title={t('customTemplates')}>
              <View style={{ paddingHorizontal: space.lg, gap: 8 }}>
                {custom.map((tpl) => (
                  <Press key={tpl.id} onPress={() => setPreviewId(tpl.id)} scale={0.98}>
                    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md }}>
                      <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name={tpl.icon as keyof typeof Ionicons.glyphMap} size={17} color={theme.accent} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{tpl.name}</Text>
                        <Text style={{ color: theme.text3, fontSize: 11.5 }}>{tpl.blocks.length} blocks</Text>
                      </View>
                      <IconBtn icon="trash" size={16} onPress={() => { deleteTemplate(tpl.id); toast(t('delete'), 'info'); }} />
                    </View>
                  </Press>
                ))}
              </View>
            </Group>
          ) : null}
          <Group title={t('builtinTemplates')}>
            <View style={{ paddingHorizontal: space.lg, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {builtins.map((tpl) => (
                <Press key={tpl.id} onPress={() => setPreviewId(tpl.id)} scale={0.96}>
                  <View style={{ width: 150, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md, gap: 8 }}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: theme.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={tpl.icon as keyof typeof Ionicons.glyphMap} size={16} color={theme.accent} />
                    </View>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }} numberOfLines={1}>{tpl.name}</Text>
                    <Text style={{ color: theme.text3, fontSize: 11.5, lineHeight: 16 }} numberOfLines={2}>{tpl.description}</Text>
                  </View>
                </Press>
              ))}
            </View>
          </Group>
        </ScrollView>
      ) : (
        <EmptyState icon="documents" title={t('noTemplates')} />
      )}

      <Sheet visible={!!preview} onClose={() => setPreviewId(null)} title={preview?.name}>
        {preview ? (
          <View style={{ gap: 14 }}>
            <View style={{ backgroundColor: theme.cardAlt, borderRadius: radius.md, padding: space.md, gap: 3, maxHeight: 280 }}>
              {preview.blocks.slice(0, 9).map((b, i) => (
                <Text key={i} style={{
                  color: b.type.startsWith('h') ? theme.text : theme.text2,
                  fontWeight: b.type.startsWith('h') ? '700' : '400',
                  fontSize: b.type === 'h1' ? 16 : b.type === 'h2' ? 15 : 13.5,
                  textAlign: isRTL ? 'right' : 'left',
                }} numberOfLines={1}>
                  {b.type === 'todo' ? (b.checked ? '☑ ' : '☐ ') : b.type === 'bullets' ? '• ' : b.type === 'numbers' ? `${i + 1}. ` : b.type === 'divider' ? '— — —' : ''}{b.text || '…'}
                </Text>
              ))}
            </View>
            <Btn label={t('useTemplate')} icon="add" onPress={() => { use(preview.id); setPreviewId(null); }} block />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
