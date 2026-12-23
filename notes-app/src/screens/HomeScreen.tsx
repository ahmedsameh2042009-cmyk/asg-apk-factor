import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { greetingKey } from '../lib/util';
import { folderPath, noteStats, buildFolderTree } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Avatar, Btn, Chip, IconBtn, Press, SectionTitle, Segmented, useRTL } from '../components/ui';
import { NoteRowList, StatCard, useNoteCollections } from '../components/NoteCard';

type Tab = 'recent' | 'pinned' | 'favorite' | 'edited';

export function HomeScreen({ navigation }: NativeStackScreenProps<any>) {
  const { user, data, settings, createNote, sync, online, pendingCount, runSync } = useApp();
  const { t, lang, isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const { active, pinned, favorite } = useNoteCollections();
  const [tab, setTab] = useState<Tab>('recent');

  const tasks = useMemo(() => Object.values(data.tasks), [data.tasks]);
  const doneTasks = tasks.filter((x) => x.done).length;
  const words = useMemo(() => Object.values(data.notes).reduce((sum, n) => sum + noteStats(n).words, 0), [data.notes]);
  const folders = useMemo(() => buildFolderTree(Object.values(data.folders), active), [data.folders, active]);
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of active) for (const tag of n.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [active]);

  const list = useMemo(() => {
    if (tab === 'pinned') return pinned;
    if (tab === 'favorite') return favorite;
    if (tab === 'edited') return [...active].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
    return [...active].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [tab, active, pinned, favorite]);

  const openNote = (noteId: string) => navigation.navigate('Editor', { noteId });
  const newNote = () => {
    const note = createNote({});
    navigation.navigate('Editor', { noteId: note.id });
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
      {/* greeting */}
      <View style={{ paddingHorizontal: space.lg, marginBottom: space.lg, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={user?.name || 'A'} color="#D93036" size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: theme.text3, fontSize: 12.5 }}>{t(greetingKey())} 👋</Text>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 }} numberOfLines={1}>{user?.name || 'ASG'}</Text>
        </View>
        <IconBtn icon={sync.status === 'offline' || !online ? 'cloud-offline' : 'cloud-done'} size={19} color={online ? (sync.status === 'error' ? theme.danger : theme.text2) : theme.warning} onPress={() => runSync()} />
        <IconBtn icon="settings-outline" size={20} onPress={() => navigation.navigate('SettingsTab')} />
      </View>

      {/* search */}
      <View style={{ paddingHorizontal: space.lg, marginBottom: space.lg }}>
        <Press onPress={() => navigation.navigate('Search')} scale={0.99}>
          <View style={{
            flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10,
            backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.md,
            paddingHorizontal: space.md, height: 46,
          }}>
            <Ionicons name="search" size={17} color={theme.text3} />
            <Text style={{ flex: 1, color: theme.text3, fontSize: 14.5, textAlign: isRTL ? 'right' : 'left' }}>{t('searchPlaceholder')}</Text>
            <View style={{ backgroundColor: theme.cardAlt, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
              <Text style={{ color: theme.text3, fontSize: 10.5, fontWeight: '700' }}>⌘K</Text>
            </View>
          </View>
        </Press>
      </View>

      {/* new note CTA */}
      <View style={{ paddingHorizontal: space.lg, marginBottom: space.lg, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
        <Btn label={t('newNote')} icon="add" onPress={newNote} block />
        <Btn label={t('chooseTemplate')} variant="secondary" icon="documents" onPress={() => navigation.navigate('Templates')} block />
      </View>

      {/* stats */}
      <View style={{ paddingHorizontal: space.lg, marginBottom: space.xl, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
        <StatCard icon="documents" value={active.length} label={t('statNotes')} tint="#D93036" />
        <StatCard icon="checkbox" value={doneTasks} label={t('statTasks')} tint="#2F9E44" />
        <StatCard icon="folder" value={Object.keys(data.folders).length} label={t('statFolders')} tint="#1971C2" />
      </View>

      {/* quick access */}
      <SectionTitle title={t('quickAccess')} style={{ paddingHorizontal: space.lg, marginBottom: 10 }} />
      <View style={{ paddingHorizontal: space.lg, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 9, flexWrap: 'wrap', marginBottom: space.xl }}>
        <Chip label={t('allNotes')} icon="documents" onPress={() => navigation.navigate('NotesTab')} />
        <Chip label={t('folders')} icon="folder" onPress={() => navigation.navigate('Folders')} />
        <Chip label={t('tasks')} icon="checkbox" onPress={() => navigation.navigate('TasksTab')} />
        <Chip label={t('favorites')} icon="heart" onPress={() => navigation.navigate('Favorites')} />
        <Chip label={t('archive')} icon="archive" onPress={() => navigation.navigate('Archive')} />
        <Chip label={t('trash')} icon="trash" onPress={() => navigation.navigate('Trash')} />
        <Chip label={t('templates')} icon="documents" onPress={() => navigation.navigate('Templates')} />
        <Chip label={t('aiTitle')} icon="sparkles" onPress={() => navigation.navigate('AITab')} />
      </View>

      {/* notes tabs */}
      <Segmented
        value={tab}
        onChange={setTab}
        style={{ paddingHorizontal: space.lg, marginBottom: 12 }}
        options={[
          { value: 'recent' as Tab, label: t('recentNotes') },
          { value: 'pinned' as Tab, label: t('pinnedNotes') },
          { value: 'favorite' as Tab, label: t('favorites') },
          { value: 'edited' as Tab, label: t('recentlyEdited') },
        ]}
      />
      {list.length ? (
        <NoteRowList notes={list} onOpen={(n) => openNote(n.id)} onNoteAction={(n) => openNote(n.id)} />
      ) : (
        <View style={{ paddingHorizontal: space.lg, marginBottom: space.xl, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.xl, alignItems: 'center', gap: 12 }}>
          <Ionicons name="create" size={26} color={theme.accent} />
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>{t('noNotesYet')}</Text>
          <Text style={{ color: theme.text3, fontSize: 13, textAlign: 'center' }}>{t('noNotesYetSub')}</Text>
          <Btn label={t('createFirstNote')} icon="add" onPress={newNote} small />
        </View>
      )}

      {/* categories: folders + tags */}
      {folders.length || allTags.length ? (
        <View style={{ marginTop: space.xl }}>
          <SectionTitle title={t('categories')} action={t('viewAll')} onAction={() => navigation.navigate('Folders')} style={{ paddingHorizontal: space.lg, marginBottom: 10 }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: 9, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
            {folders.map((folder) => (
              <Press key={folder.id} onPress={() => navigation.navigate('FolderNotes', { folderId: folder.id, title: folder.name })} scale={0.96}>
                <View style={{ width: 128, backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md, gap: 7 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: folder.color + '22', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={folder.icon as keyof typeof Ionicons.glyphMap} size={15} color={folder.color} />
                  </View>
                  <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '600' }} numberOfLines={1}>{folder.name}</Text>
                  <Text style={{ color: theme.text3, fontSize: 11 }}>{folder.count} {t('notes')}</Text>
                </View>
              </Press>
            ))}
            {allTags.map(([tag]) => (
              <Press key={tag} onPress={() => navigation.navigate('Search', { query: `#${tag}` })} scale={0.96}>
                <View style={{ backgroundColor: theme.accentSoft, borderRadius: radius.lg, borderWidth: 1, borderColor: 'transparent', padding: space.md, minWidth: 90, alignItems: 'center' }}>
                  <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '700' }}>#{tag}</Text>
                </View>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* words written */}
      <View style={{ paddingHorizontal: space.lg, marginTop: space.xl }}>
        <View style={{ backgroundColor: theme.accent, borderRadius: radius.lg, padding: space.lg, gap: 4, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center' }}>
          <Ionicons name="sparkles" size={20} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }}>{words.toLocaleString()}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12.5 }}>{t('statWords')}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
