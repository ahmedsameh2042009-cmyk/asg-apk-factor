import React, { useMemo } from 'react';
import { View, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { NotesBrowser } from '../components/NoteCard';
import { IconBtn } from '../components/ui';
import { space } from '../theme';
import type { Note } from '../types';
import { exportNote } from '../lib/exporters';

type P = { navigation: any; route: any };

export function FavoritesScreen({ navigation }: P) {
  const { data, t } = { data: useApp().data, t: useI18n().t };
  const app = useApp();
  const { isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const notes = useMemo(() => Object.values(data.notes).filter((n) => n.favorite && !n.trashed && !n.archived), [data.notes]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 8, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800' }}>{t('favorites')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{notes.length} {t('notes')}</Text>
        </View>
      </View>
      <NotesBrowser
        notes={notes}
        onOpen={(n: Note) => navigation.navigate('Editor', { noteId: n.id })}
        onNoteAction={(n: Note) => navigation.navigate('Editor', { noteId: n.id })}
        emptyIcon="heart"
        emptyTitle={t('emptyFavorites')}
        emptySubtitle={t('emptyFavoritesSub')}
        onRefresh={() => app.runSync()}
      />
    </View>
  );
}

export function ArchiveScreen({ navigation }: P) {
  const app = useApp();
  const { t, isRTL } = useI18n();
  const { theme, data } = useApp();
  const insets = useSafeAreaInsets();
  const notes = useMemo(() => Object.values(data.notes).filter((n) => n.archived && !n.trashed), [data.notes]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 8, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800' }}>{t('archive')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{notes.length} {t('notes')}</Text>
        </View>
      </View>
      <NotesBrowser
        notes={notes}
        onOpen={(n: Note) => navigation.navigate('Editor', { noteId: n.id })}
        onNoteAction={(n: Note) => { app.updateNote(n.id, { archived: false }); app.toast(t('unarchive'), 'success'); }}
        emptyIcon="archive"
        emptyTitle={t('emptyArchive')}
        emptySubtitle={t('emptyArchiveSub')}
        onRefresh={() => app.runSync()}
      />
    </View>
  );
}

export function TrashScreen({ navigation }: P) {
  const app = useApp();
  const { t, isRTL, lang } = useI18n();
  const { theme, data } = useApp();
  const insets = useSafeAreaInsets();
  const notes = useMemo(() => Object.values(data.notes).filter((n) => n.trashed), [data.notes]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 8, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800' }}>{t('trash')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{notes.length} {t('notes')}</Text>
        </View>
      </View>
      {notes.length ? (
        <NotesBrowser
          notes={notes}
          onOpen={(n: Note) => navigation.navigate('Editor', { noteId: n.id })}
          onNoteAction={(n: Note) => { app.restoreNote(n.id); app.toast(t('noteRestored'), 'success'); }}
          emptyIcon="trash"
          emptyTitle={t('emptyTrash')}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 10 }}>
          <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700' }}>{t('emptyTrash')}</Text>
          <Text style={{ color: theme.text3, fontSize: 13, textAlign: 'center' }}>{t('emptyTrashSub')}</Text>
        </View>
      )}
    </View>
  );
}
