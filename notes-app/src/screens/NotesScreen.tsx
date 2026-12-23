import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Note, SortKey } from '../types';
import { sortNotes, folderPath } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Btn, Chip, EmptyState, IconBtn, Press, Segmented, Sheet, useRTL } from '../components/ui';
import { NotesBrowser } from '../components/NoteCard';
import { exportNote } from '../lib/exporters';

export function NotesScreen({ navigation, route }: NativeStackScreenProps<any>) {
  const { data, settings, setSettings, createNote, toggleNoteFlag, deleteNote, duplicateNote, updateNote, toast, runSync } = useApp();
  const { t, isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [grid, setGrid] = useState(false);
  const [showSort, setShowSort] = useState(false);
  const [showActions, setShowActions] = useState<Note | null>(null);

  const folderId: string | null | undefined = route.params?.folderId;
  const title: string = route.params?.title || t('allNotes');

  const notes = useMemo(() => {
    let list = Object.values(data.notes).filter((n) => !n.trashed && !n.archived);
    if (folderId !== undefined) list = list.filter((n) => (folderId === null ? !n.folderId : n.folderId === folderId));
    return sortNotes(list, settings.sort);
  }, [data.notes, folderId, settings.sort]);

  const openNote = (note: Note) => navigation.navigate('Editor', { noteId: note.id });

  const newNote = () => {
    const note = createNote({ folderId: folderId === undefined ? null : folderId });
    navigation.navigate('Editor', { noteId: note.id });
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }} numberOfLines={1}>{title}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{notes.length} {t('notes')}</Text>
        </View>
        <IconBtn icon="search" size={19} onPress={() => navigation.navigate('Search')} />
        <IconBtn icon={grid ? 'list' : 'grid'} size={19} onPress={() => setGrid(!grid)} />
        <IconBtn icon="options" size={19} onPress={() => setShowSort(true)} />
        <IconBtn icon="add" size={22} color={theme.accent} onPress={newNote} />
      </View>

      <NotesBrowser
        notes={notes}
        grid={grid}
        onOpen={openNote}
        onNoteAction={(note) => setShowActions(note)}
        onRefresh={() => runSync()}
        emptyIcon="documents"
        emptyTitle={folderId ? t('emptyFolder') : t('noNotesYet')}
        emptySubtitle={folderId ? t('noNotesYetSub') : t('noNotesYetSub')}
        emptyAction={t('createFirstNote')}
        onEmptyAction={newNote}
      />

      <Sheet visible={showSort} onClose={() => setShowSort(false)} title={t('sort')}>
        <View style={{ gap: 9 }}>
          {(['edited', 'created', 'title'] as SortKey[]).map((key) => (
            <Press key={key} onPress={() => { setSettings({ sort: key }); setShowSort(false); }} scale={0.98}>
              <View style={{
                flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: radius.md,
                borderWidth: 1, borderColor: settings.sort === key ? theme.accent : theme.border,
                backgroundColor: settings.sort === key ? theme.accentSoft : theme.card,
              }}>
                <Ionicons name={key === 'edited' ? 'time' : key === 'created' ? 'calendar' : 'text'} size={16} color={theme.text2} />
                <Text style={{ flex: 1, color: theme.text, fontSize: 14.5, fontWeight: '600' }}>
                  {key === 'edited' ? t('sortEdited') : key === 'created' ? t('sortCreated') : t('sortTitle')}
                </Text>
                {settings.sort === key ? <Ionicons name="checkmark" size={16} color={theme.accent} /> : null}
              </View>
            </Press>
          ))}
        </View>
      </Sheet>

      <Sheet visible={!!showActions} onClose={() => setShowActions(null)} title={showActions?.title || t('untitled')}>
        {showActions ? (
          <View style={{ gap: 9 }}>
            <Btn label={showActions.pinned ? t('unpin') : t('pin')} variant="secondary" icon="pin" block onPress={() => { toggleNoteFlag(showActions.id, 'pinned'); setShowActions(null); }} />
            <Btn label={t('favorites')} variant="secondary" icon="heart" block onPress={() => { toggleNoteFlag(showActions.id, 'favorite'); setShowActions(null); }} />
            <Btn label={showActions.archived ? t('unarchive') : t('archive')} variant="secondary" icon="archive" block onPress={() => { toggleNoteFlag(showActions.id, 'archived'); setShowActions(null); }} />
            <Btn label={t('moveToFolder')} variant="secondary" icon="folder" block onPress={() => { setShowActions(null); navigation.navigate('Editor', { noteId: showActions.id }); }} />
            <Btn label={t('duplicate')} variant="secondary" icon="copy" block onPress={() => { duplicateNote(showActions.id); toast(t('noteDuplicated'), 'success'); setShowActions(null); }} />
            <Btn label={t('exportAs') + ' TXT'} variant="secondary" icon="download" block onPress={async () => { await exportNote(showActions, 'txt'); setShowActions(null); }} />
            <Btn label={t('delete')} variant="danger" icon="trash" block onPress={() => { deleteNote(showActions.id); toast(t('movedToTrash')); setShowActions(null); }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
