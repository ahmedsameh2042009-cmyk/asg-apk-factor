import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { searchNotes } from '../lib/noteUtils';
import { radius, space } from '../theme';
import { Btn, Chip, EmptyState, IconBtn, Press, Sheet, useRTL } from '../components/ui';
import { PlainText } from '../components/FormattedText';

type P = { navigation: any; route: any };

export function SearchScreen({ navigation, route }: P) {
  const { data, settings } = useApp();
  const { t, isRTL, lang } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const initial = String(route.params?.query || '').replace(/^#/, '');
  const [query, setQuery] = useState(initial);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [range, setRange] = useState<'any' | 'week' | 'month' | 'year'>('any');
  const [showFilters, setShowFilters] = useState(false);

  const notes = useMemo(() => Object.values(data.notes).filter((n) => !n.trashed), [data.notes]);
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) for (const tg of n.tags) set.add(tg);
    return [...set].sort();
  }, [notes]);

  const since = useMemo(() => {
    const day = 86400000;
    if (range === 'week') return Date.now() - 7 * day;
    if (range === 'month') return Date.now() - 30 * day;
    if (range === 'year') return Date.now() - 365 * day;
    return 0;
  }, [range]);

  const hits = useMemo(() => {
    const results = searchNotes(notes, query, {
      folderId: folderId === null ? undefined : folderId,
      tag: tag || undefined,
      since: since || undefined,
    });
    return results.slice(0, 60);
  }, [notes, query, folderId, tag, since]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: radius.md, height: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('searchNotes')}
            placeholderTextColor={theme.text3}
            autoFocus
            style={{ color: theme.text, fontSize: 15, paddingVertical: 0, textAlign: isRTL ? 'right' : 'left' }}
          />
        </View>
        <IconBtn icon="options" size={19} onPress={() => setShowFilters(true)} />
      </View>

      {query || folderId || tag || range !== 'any' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }} contentContainerStyle={{ paddingHorizontal: space.lg, gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
          {folderId ? <Chip label={data.folders[folderId]?.name || ''} icon="folder" active onPress={() => setFolderId(null)} /> : null}
          {tag ? <Chip label={`#${tag}`} icon="pricetags" active onPress={() => setTag(null)} /> : null}
          {range !== 'any' ? <Chip label={rangeLabel(range, t)} icon="calendar" active onPress={() => setRange('any')} /> : null}
          {query ? <Chip label={query} icon="search" /> : null}
        </ScrollView>
      ) : (
        <Text style={{ color: theme.text3, fontSize: 12, paddingHorizontal: space.lg, marginBottom: 8 }}>{t('searchHint')}</Text>
      )}

      {hits.length ? (
        <FlatList
          data={hits}
          keyExtractor={(h) => h.note.id}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: 9, paddingBottom: 110 }}
          renderItem={({ item }) => {
            const folder = item.note.folderId ? data.folders[item.note.folderId] : undefined;
            return (
              <Press onPress={() => navigation.navigate('Editor', { noteId: item.note.id })} scale={0.98}>
                <View style={{ backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border, padding: space.md, gap: 6 }}>
                  <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 7 }}>
                    {folder ? <Ionicons name={folder.icon as keyof typeof Ionicons.glyphMap} size={13} color={folder.color} /> : <Ionicons name="document-text" size={13} color={theme.text3} />}
                    <PlainText text={item.note.title || t('untitled')} style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: '700', textAlign: isRTL ? 'right' : 'left' }} numberOfLines={1} />
                    {item.note.pinned ? <Ionicons name="pin" size={12} color={theme.accent} /> : null}
                  </View>
                  {item.snippet ? (
                    <Text style={{ color: theme.text3, fontSize: 12.5, lineHeight: 18, textAlign: isRTL ? 'right' : 'left' }} numberOfLines={2}>{item.snippet}</Text>
                  ) : null}
                  <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
                    {folder ? <Text style={{ color: theme.text3, fontSize: 11 }}>· {folder.name}</Text> : null}
                    {item.note.tags.slice(0, 3).map((tg) => <Text key={tg} style={{ color: theme.accent, fontSize: 11 }}>#{tg}</Text>)}
                  </View>
                </View>
              </Press>
            );
          }}
        />
      ) : (
        <EmptyState icon="search" title={query ? t('noResults') : t('searchNotes')} subtitle={query ? t('noResultsSub') : t('searchHint')} />
      )}

      <Sheet visible={showFilters} onClose={() => setShowFilters(false)} title={t('filter')}>
        <View style={{ gap: 14 }}>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>{t('anyFolder')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
              <Chip label={t('anyFolder')} active={folderId === null} onPress={() => setFolderId(null)} icon="folder-open" />
              {Object.values(data.folders).map((f) => (
                <Chip key={f.id} label={f.name} active={folderId === f.id} onPress={() => setFolderId(f.id)} />
              ))}
            </ScrollView>
          </View>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>{t('anyTag')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
              <Chip label={t('anyTag')} active={tag === null} onPress={() => setTag(null)} />
              {allTags.map((tg) => (
                <Chip key={tg} label={`#${tg}`} active={tag === tg} onPress={() => setTag(tg)} />
              ))}
            </ScrollView>
          </View>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8 }}>{t('anyTime')}</Text>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 7 }}>
              {(['any', 'week', 'month', 'year'] as const).map((r) => (
                <Chip key={r} label={rangeLabel(r, t)} active={range === r} onPress={() => setRange(r)} />
              ))}
            </View>
          </View>
          <Btn label={t('apply')} icon="checkmark" onPress={() => setShowFilters(false)} />
        </View>
      </Sheet>
    </View>
  );
}

function rangeLabel(r: 'any' | 'week' | 'month' | 'year', t: (k: any) => string) {
  if (r === 'week') return t('lastWeek');
  if (r === 'month') return t('lastMonth');
  if (r === 'year') return t('lastYear');
  return t('anyTime');
}
