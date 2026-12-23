import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { noteStats } from '../lib/noteUtils';
import { formatDateTime, relativeDate } from '../lib/util';
import { radius, space } from '../theme';
import { Btn, EmptyState, IconBtn, Press, Sheet } from '../components/ui';
import { NoteBody } from '../components/NoteBody';

type P = { navigation: any; route: any };

export function HistoryScreen({ navigation, route }: P) {
  const { data, updateNote, addRevision, toast } = useApp();
  const { t, isRTL, lang } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const noteId: string = route.params?.noteId;
  const note = data.notes[noteId];
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);

  if (!note) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: theme.text3 }}>{t('error')}</Text>
      </View>
    );
  }

  const revisions = note.revisions || [];
  const preview = previewIdx !== null ? revisions[previewIdx] : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800' }}>{t('history')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{revisions.length} · {note.title || t('untitled')}</Text>
        </View>
        <IconBtn icon="add" size={20} color={theme.accent} onPress={() => { addRevision(noteId); toast(t('revisionSaved'), 'success'); }} />
      </View>

      {revisions.length ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: 9, paddingBottom: 120 }}>
          {revisions.map((rev, i) => (
            <Press key={rev.id} onPress={() => setPreviewIdx(i)} scale={0.98}>
              <View style={{ backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md, gap: 6 }}>
                <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="time" size={14} color={theme.text3} />
                  <Text style={{ flex: 1, color: theme.text, fontSize: 13.5, fontWeight: '600' }}>{formatDateTime(rev.at, lang)}</Text>
                  <Text style={{ color: theme.text3, fontSize: 11.5 }}>{relativeDate(rev.at, lang)}</Text>
                </View>
                <Text style={{ color: theme.text2, fontSize: 12.5 }} numberOfLines={1}>{rev.title || t('untitled')} · {rev.words} {t('words')}</Text>
              </View>
            </Press>
          ))}
        </ScrollView>
      ) : (
        <EmptyState icon="time" title={t('noHistory')} subtitle={t('noHistorySub')} />
      )}

      <Sheet visible={previewIdx !== null} onClose={() => setPreviewIdx(null)} title={t('history')}>
        {preview ? (
          <View style={{ gap: 14 }}>
            <ScrollView style={{ maxHeight: 380, backgroundColor: theme.card, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, padding: space.md }}>
              <NoteBody blocks={preview.blocks} fontSize={14} />
            </ScrollView>
            <Btn label={t('restoreRevision')} icon="refresh" onPress={() => {
              updateNote(noteId, { title: preview.title, blocks: preview.blocks.map((b) => ({ ...b })) });
              toast(t('noteRestored'), 'success');
              setPreviewIdx(null);
              navigation.goBack();
            }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
