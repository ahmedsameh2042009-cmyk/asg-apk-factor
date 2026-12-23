import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import { folderColors, folderIcons, radius, space } from '../theme';
import { buildFolderTree } from '../lib/noteUtils';
import { Btn, Chip, Field, IconBtn, Press, Sheet, useRTL } from '../components/ui';

type P = { navigation: any };

export function FoldersScreen({ navigation }: P) {
  const { data, createFolder, updateFolder, deleteFolder, toast } = useApp();
  const { t, isRTL } = useI18n();
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(folderColors[0]);
  const [icon, setIcon] = useState('folder');
  const [parentId, setParentId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const notes = useMemo(() => Object.values(data.notes).filter((n) => !n.trashed), [data.notes]);
  const tree = useMemo(() => buildFolderTree(Object.values(data.folders), notes), [data.folders, notes]);

  const openNew = (parent: string | null = null) => {
    setEditingId('new');
    setName('');
    setColor(folderColors[Math.floor(Math.random() * folderColors.length)]);
    setIcon('folder');
    setParentId(parent);
  };

  const openEdit = (id: string) => {
    const folder = data.folders[id];
    if (!folder) return;
    setEditingId(id);
    setName(folder.name);
    setColor(folder.color);
    setIcon(folder.icon);
    setParentId(folder.parentId);
  };

  const save = () => {
    if (!name.trim()) return;
    if (editingId === 'new') {
      createFolder(name.trim(), parentId, color, icon);
      toast(t('folderSaved'), 'success');
    } else if (editingId) {
      updateFolder(editingId, { name: name.trim(), color, icon, parentId });
      toast(t('folderSaved'), 'success');
    }
    setEditingId(null);
  };

  const rows: { id: string; name: string; color: string; icon: string; depth: number; count: number }[] = [];
  const walk = (nodes: ReturnType<typeof buildFolderTree>) => {
    for (const n of nodes) {
      rows.push({ id: n.id, name: n.name, color: n.color, icon: n.icon, depth: n.depth, count: n.count });
      walk(n.children);
    }
  };
  walk(tree);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top + 6 }}>
      <View style={{ paddingHorizontal: space.lg, marginBottom: 10, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 }}>{t('folders')}</Text>
          <Text style={{ color: theme.text3, fontSize: 12 }}>{rows.length} {t('folders')}</Text>
        </View>
        <IconBtn icon="add" size={22} color={theme.accent} onPress={() => openNew(null)} />
      </View>

      {rows.length ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: 8, paddingBottom: 120 }}>
          {rows.map((folder) => (
            <Press key={folder.id} onPress={() => navigation.navigate('FolderNotes', { folderId: folder.id, title: folder.name })} onLongPress={() => openEdit(folder.id)} delay={260} scale={0.98}>
              <View style={{
                flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12,
                backgroundColor: theme.card, borderRadius: radius.lg, borderWidth: 1, borderColor: theme.border,
                padding: space.md, marginStart: folder.depth * 22,
              }}>
                <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: folder.color + '22', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={folder.icon as keyof typeof Ionicons.glyphMap} size={17} color={folder.color} />
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700', textAlign: isRTL ? 'right' : 'left' }} numberOfLines={1}>{folder.name}</Text>
                  <Text style={{ color: theme.text3, fontSize: 11.5 }}>{folder.count} {t('notes')}</Text>
                </View>
                <IconBtn icon="ellipsis-horizontal" size={17} onPress={() => openEdit(folder.id)} />
              </View>
            </Press>
          ))}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: 12 }}>
          <Ionicons name="folder-open" size={34} color={theme.accent} />
          <Text style={{ color: theme.text, fontSize: 16.5, fontWeight: '700' }}>{t('noFolders')}</Text>
          <Text style={{ color: theme.text3, fontSize: 13, textAlign: 'center' }}>{t('createFolderFirst')}</Text>
          <Btn label={t('newFolder')} icon="add" onPress={() => openNew(null)} small />
        </View>
      )}

      <Sheet visible={editingId !== null} onClose={() => setEditingId(null)} title={editingId === 'new' ? t('newFolder') : t('renameFolder')}>
        <View style={{ gap: 14 }}>
          <Field label={t('folderName')} value={name} onChangeText={setName} placeholder={t('folderName')} autoFocus />
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('chooseColor')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
              {folderColors.map((c) => (
                <Press key={c} onPress={() => setColor(c)} scale={0.9}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c, borderWidth: 2.5, borderColor: color === c ? theme.text : 'transparent' }} />
                </Press>
              ))}
            </View>
          </View>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('chooseIcon')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
              {folderIcons.map((ic) => (
                <Press key={ic} onPress={() => setIcon(ic)} scale={0.9}>
                  <View style={{
                    width: 42, height: 42, borderRadius: 13, borderWidth: 1.5,
                    borderColor: icon === ic ? theme.accent : theme.border,
                    backgroundColor: icon === ic ? theme.accentSoft : theme.card,
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Ionicons name={ic as keyof typeof Ionicons.glyphMap} size={18} color={icon === ic ? theme.accent : theme.text2} />
                  </View>
                </Press>
              ))}
            </ScrollView>
          </View>
          <View>
            <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '600', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('parentFolder')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
              <Chip label={t('rootLevel')} active={parentId === null} onPress={() => setParentId(null)} icon="folder-open" />
              {rows.filter((r) => r.id !== editingId).map((f) => (
                <Chip key={f.id} label={f.name} active={parentId === f.id} onPress={() => setParentId(f.id)} />
              ))}
            </ScrollView>
          </View>
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
            <Btn label={t('save')} icon="checkmark" onPress={save} block />
            {editingId !== 'new' ? (
              <Btn label={t('delete')} variant="danger" icon="trash" onPress={() => setConfirmDelete(editingId as string)} block />
            ) : null}
          </View>
        </View>
      </Sheet>

      <Sheet visible={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={t('deleteFolder')}>
        <Text style={{ color: theme.text2, fontSize: 14, lineHeight: 21, textAlign: isRTL ? 'right' : 'left', marginBottom: 16 }}>
          {t('deleteFolderConfirm', { name: confirmDelete ? data.folders[confirmDelete]?.name || '' : '' })}
        </Text>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
          <Btn label={t('cancel')} variant="secondary" onPress={() => setConfirmDelete(null)} block />
          <Btn label={t('delete')} variant="danger" onPress={() => { if (confirmDelete) { deleteFolder(confirmDelete); toast(t('folderDeleted'), 'success'); } setConfirmDelete(null); setEditingId(null); }} block />
        </View>
      </Sheet>
    </View>
  );
}
