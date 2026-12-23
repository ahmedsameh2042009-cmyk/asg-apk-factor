import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Note } from '../types';
import { folderPath, noteExcerpt, noteStats, sortNotes } from '../lib/noteUtils';
import { relativeDate } from '../lib/util';
import { radius, space } from '../theme';
import { Btn, Chip, EmptyState, IconBtn, Press, useRTL } from './ui';
import { PlainText } from './FormattedText';

export function NoteCard({
  note, onOpen, onLongPress, compact, showFolder = true,
}: {
  note: Note; onOpen: () => void; onLongPress?: () => void; compact?: boolean; showFolder?: boolean;
}) {
  const { theme, data } = useApp();
  const { t, isRTL, lang } = useI18n();
  const stats = useMemo(() => noteStats(note), [note]);
  const folder = note.folderId ? data.folders[note.folderId] : undefined;
  const excerpt = useMemo(() => noteExcerpt(note, compact ? 80 : 120), [note, compact]);

  return (
    <Press onPress={onOpen} onLongPress={onLongPress} delay={280} style={{ flex: 1 }}>
      <View style={{
        backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border,
        padding: compact ? 12 : space.lg, overflow: 'hidden', gap: 8,
      }}>
        {note.cover ? (
          <View style={{ height: 54, borderRadius: radius.md, overflow: 'hidden', marginHorizontal: -4, marginTop: -2 }}>
            {note.cover.kind === 'color' ? (
              <View style={{ flex: 1, backgroundColor: note.cover.value }} />
            ) : (
              <Image source={{ uri: note.cover.value }} style={{ flex: 1 }} contentFit="cover" transition={150} />
            )}
          </View>
        ) : null}
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ flex: 1 }}>
            <PlainText
              text={note.title || t('untitled')}
              style={{ color: note.title ? theme.text : theme.text3, fontSize: compact ? 14.5 : 16, fontWeight: '700', textAlign: isRTL ? 'right' : 'left' }}
              numberOfLines={1}
            />
          </View>
          {note.pinned ? <Ionicons name="pin" size={13} color={theme.accent} /> : null}
          {note.favorite ? <Ionicons name="heart" size={13} color={theme.accent} /> : null}
        </View>
        {excerpt ? (
          <Text style={{ color: theme.text3, fontSize: compact ? 12.5 : 13, lineHeight: 18, textAlign: isRTL ? 'right' : 'left' }} numberOfLines={compact ? 1 : 2}>
            {excerpt}
          </Text>
        ) : null}
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {showFolder && folder ? (
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 4, backgroundColor: theme.cardAlt, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Ionicons name={folder.icon as keyof typeof Ionicons.glyphMap} size={11} color={folder.color} />
              <Text style={{ color: theme.text3, fontSize: 11 }} numberOfLines={1}>{folder.name}</Text>
            </View>
          ) : null}
          {stats.tasksTotal ? (
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 3 }}>
              <Ionicons name="checkbox" size={11} color={stats.tasksDone === stats.tasksTotal ? theme.success : theme.text3} />
              <Text style={{ color: theme.text3, fontSize: 11 }}>{stats.tasksDone}/{stats.tasksTotal}</Text>
            </View>
          ) : null}
          {note.tags.slice(0, 2).map((tag) => (
            <Text key={tag} style={{ color: theme.accent, fontSize: 11, backgroundColor: theme.accentSoft, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 }} numberOfLines={1}>
              #{tag}
            </Text>
          ))}
          <View style={{ flex: 1 }} />
          <Text style={{ color: theme.text3, fontSize: 11 }}>{relativeDate(note.updatedAt, lang)}</Text>
        </View>
      </View>
    </Press>
  );
}

export interface NotesBrowserProps {
  notes: Note[];
  onOpen: (note: Note) => void;
  onNoteAction: (note: Note) => void;
  emptyIcon: keyof typeof Ionicons.glyphMap;
  emptyTitle: string;
  emptySubtitle?: string;
  emptyAction?: string;
  onEmptyAction?: () => void;
  grid?: boolean;
  numColumns?: number;
  onRefresh?: () => Promise<void> | void;
  refreshing?: boolean;
  header?: React.ReactNode;
  showFolder?: boolean;
}

export function NotesBrowser({
  notes, onOpen, onNoteAction, emptyIcon, emptyTitle, emptySubtitle, emptyAction, onEmptyAction,
  grid, numColumns = 2, onRefresh, refreshing, header, showFolder = true,
}: NotesBrowserProps) {
  const { settings } = useApp();
  const { isRTL, lang } = useI18n();
  const { theme } = useApp();
  const [refreshingLocal, setRefreshingLocal] = useState(false);
  const sorted = useMemo(() => sortNotes(notes, settings.sort), [notes, settings.sort]);

  const handleRefresh = async () => {
    setRefreshingLocal(true);
    try { await onRefresh?.(); } finally { setTimeout(() => setRefreshingLocal(false), 400); }
  };

  if (!notes.length) {
    return (
      <View style={{ flex: 1 }}>
        {header}
        <EmptyState icon={emptyIcon} title={emptyTitle} subtitle={emptySubtitle} actionLabel={emptyAction} onAction={onEmptyAction} />
      </View>
    );
  }

  return (
    <FlatList
      data={sorted}
      keyExtractor={(n) => n.id}
      numColumns={grid ? numColumns : 1}
      key={grid ? `g${numColumns}` : 'l'}
      columnWrapperStyle={grid ? { gap: 10, paddingHorizontal: space.lg } : undefined}
      contentContainerStyle={{ gap: 10, paddingBottom: 110, paddingTop: 8 }}
      ListHeaderComponent={header}
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing || refreshingLocal} onRefresh={handleRefresh} tintColor={theme.accent} colors={[theme.accent]} />
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={{ paddingHorizontal: grid ? 0 : space.lg, flex: grid ? 1 / numColumns : undefined }}>
          <NoteCard note={item} onOpen={() => onOpen(item)} onLongPress={() => onNoteAction(item)} compact={grid} showFolder={showFolder} />
        </View>
      )}
    />
  );
}

export function NoteRowList({ notes, onOpen, onNoteAction }: { notes: Note[]; onOpen: (n: Note) => void; onNoteAction: (n: Note) => void }) {
  const { theme, data } = useApp();
  const { t, isRTL, lang } = useI18n();
  const { settings } = useApp();
  const sorted = useMemo(() => sortNotes(notes, settings.sort), [notes, settings.sort]);
  if (!notes.length) return <EmptyState icon="documents" title={t('noNotesYet')} subtitle={t('noNotesYetSub')} />;
  return (
    <View style={{ gap: 2 }}>
      {sorted.slice(0, 12).map((note) => {
        const folder = note.folderId ? data.folders[note.folderId] : undefined;
        return (
          <Press key={note.id} onPress={() => onOpen(note)} onLongPress={() => onNoteAction(note)} delay={260} scale={0.99}>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: space.lg }}>
              <View style={{ width: 3, height: 34, borderRadius: 2, backgroundColor: folder ? folder.color : theme.border }} />
              <View style={{ flex: 1, gap: 2 }}>
                <PlainText text={note.title || t('untitled')} style={{ color: note.title ? theme.text : theme.text3, fontSize: 14.5, fontWeight: '600', textAlign: isRTL ? 'right' : 'left' }} numberOfLines={1} />
                <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: theme.text3, fontSize: 11.5 }}>{relativeDate(note.updatedAt, lang)}</Text>
                  {folder ? <Text style={{ color: theme.text3, fontSize: 11.5 }} numberOfLines={1}>· {folder.name}</Text> : null}
                  {note.favorite ? <Ionicons name="heart" size={11} color={theme.accent} /> : null}
                </View>
              </View>
              {note.pinned ? <Ionicons name="pin" size={13} color={theme.accent} /> : null}
              <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={15} color={theme.text3} />
            </View>
          </Press>
        );
      })}
    </View>
  );
}

export function StatCard({ icon, value, label, tint }: { icon: keyof typeof Ionicons.glyphMap; value: string | number; label: string; tint: string }) {
  const { theme } = useApp();
  const { isRTL } = useI18n();
  return (
    <View style={{ flex: 1, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md, gap: 6, alignItems: 'flex-start' }}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: tint + '22', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={16} color={tint} />
      </View>
      <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 }}>{value}</Text>
      <Text style={{ color: theme.text3, fontSize: 11.5, textAlign: isRTL ? 'right' : 'left' }}>{label}</Text>
    </View>
  );
}

export function useNoteCollections() {
  const { data } = useApp();
  return useMemo(() => {
    const active = Object.values(data.notes).filter((n) => !n.trashed && !n.archived);
    return {
      active,
      pinned: active.filter((n) => n.pinned),
      favorite: active.filter((n) => n.favorite),
      archived: Object.values(data.notes).filter((n) => n.archived && !n.trashed),
      trashed: Object.values(data.notes).filter((n) => n.trashed),
    };
  }, [data.notes]);
}
