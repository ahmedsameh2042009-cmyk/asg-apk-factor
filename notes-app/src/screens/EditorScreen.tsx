import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Block, Note } from '../types';
import { notePlainText, noteStats, newBlock, textToBlocks } from '../lib/noteUtils';
import { noteBodyText } from '../lib/noteUtils';
import { coverColors, radius, space } from '../theme';
import { Btn, Chip, Field, IconBtn, Press, Sheet, useRTL } from '../components/ui';
import { BlockEditor } from '../components/BlockEditor';
import { NoteBody } from '../components/NoteBody';
import { AIPanel } from '../components/AIPanel';
import { decodeShareLink, encodeShareLink, exportNote, exportNotePdf, pickTextFile, printNote, shareText } from '../lib/exporters';
import { formatDateTime, timeAgoShort, uid } from '../lib/util';
import * as Clipboard from 'expo-clipboard';

type RootStackParamList = { Editor: { noteId: string } | undefined };

export function EditorScreen({ route, navigation }: NativeStackScreenProps<any>) {
  const noteId: string | undefined = route.params?.noteId;
  const { theme, data, settings, updateNote, deleteNote, duplicateNote, addRevision, createTask, saveTemplate, toast, t: _t } = useApp();
  const { t, lang, isRTL } = useI18n();
  const insets = useSafeAreaInsets();

  const note = data.notes[noteId || ''];

  const [title, setTitle] = useState(note?.title ?? '');
  const [blocks, setBlocks] = useState<Block[]>(note?.blocks ?? [newBlock('p')]);
  const [tags, setTags] = useState<string[]>(note?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [fontSize, setFontSize] = useState(note?.fontSize ?? settings.fontSize);
  const [preview, setPreview] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showMove, setShowMove] = useState(false);
  const [showCover, setShowCover] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // undo / redo history
  const history = useRef<{ title: string; blocks: Block[] }[]>([]);
  const future = useRef<{ title: string; blocks: Block[] }[]>([]);
  const [histVersion, setHistVersion] = useState(0);
  const lastSnapshot = useRef('');

  useEffect(() => {
    if (!note) return;
    setTitle(note.title);
    setBlocks(note.blocks);
    setTags(note.tags);
    setFontSize(note.fontSize ?? settings.fontSize);
    history.current = [{ title: note.title, blocks: note.blocks }];
    lastSnapshot.current = JSON.stringify({ title: note.title, blocks: note.blocks });
  }, [note?.id]);

  /* autosave — instant, debounced 350ms */
  useEffect(() => {
    if (!noteId || !note) return;
    const serialized = JSON.stringify({ title, blocks, tags, fontSize });
    if (serialized === lastSnapshot.current) return;
    const timer = setTimeout(() => {
      updateNote(noteId, { title, blocks, tags, fontSize });
      lastSnapshot.current = serialized;
      setSavedAt(Date.now());
      const snap = JSON.stringify({ title, blocks: blocks.map((b) => ({ ...b })) });
      const prev = history.current[history.current.length - 1];
      if (!prev || JSON.stringify({ title: prev.title, blocks: prev.blocks }) !== snap) {
        history.current.push({ title, blocks: blocks.map((b) => ({ ...b })) });
        if (history.current.length > 80) history.current.shift();
        future.current = [];
        setHistVersion((v) => v + 1);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [title, blocks, tags, fontSize, noteId, note, updateNote]);

  // periodic revision snapshot
  useEffect(() => {
    if (!noteId) return;
    const interval = setInterval(() => addRevision(noteId), 90000);
    return () => clearInterval(interval);
  }, [noteId, addRevision]);

  useEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const stats = useMemo(() => noteStats({ ...(note || ({} as Note)), title, blocks, tags } as Note), [title, blocks, tags, note]);

  const saveSnapshotNow = useCallback(() => {
    if (!noteId) return;
    updateNote(noteId, { title, blocks, tags, fontSize });
    setSaving(true);
    setTimeout(() => setSaving(false), 500);
    setSavedAt(Date.now());
    toast(t('autoSaved'), 'success');
  }, [noteId, title, blocks, tags, fontSize, updateNote, toast]);

  const undo = useCallback(() => {
    if (history.current.length < 2) return;
    const current = history.current.pop()!;
    future.current.push(current);
    const prev = history.current[history.current.length - 1];
    setTitle(prev.title);
    setBlocks(prev.blocks.map((b) => ({ ...b })));
    setHistVersion((v) => v + 1);
    if (noteId) updateNote(noteId, { title: prev.title, blocks: prev.blocks });
  }, [noteId, updateNote]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(next);
    setTitle(next.title);
    setBlocks(next.blocks.map((b) => ({ ...b })));
    setHistVersion((v) => v + 1);
    if (noteId) updateNote(noteId, { title: next.title, blocks: next.blocks });
  }, [noteId, updateNote]);

  /* web keyboard shortcuts */
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const key = e.key.toLowerCase();
      if (key === 's') { e.preventDefault(); saveSnapshotNow(); }
      else if (key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (key === 'p') { e.preventDefault(); setPreview((v) => !v); }
      else if (key === 'b') { e.preventDefault(); /* toolbar handles bold via touch; hint only */ }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo, saveSnapshotNow]);

  const pickImage = useCallback(async (cb: (uri: string | null) => void) => {
    try {
      const ImagePicker = require('expo-image-picker');
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.72,
        base64: true,
      });
      if (res.canceled || !res.assets?.length) return cb(null);
      const asset = res.assets[0];
      cb(asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri);
    } catch {
      cb(null);
    }
  }, []);

  if (!note) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Text style={{ color: theme.text3 }}>{t('error')}</Text>
      </View>
    );
  }

  const cover = note.cover;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      {/* header */}
      <View style={{ paddingHorizontal: space.md, paddingBottom: 6, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
        <IconBtn icon={isRTL ? 'chevron-forward' : 'chevron-back'} onPress={() => navigation.goBack()} size={21} />
        <View style={{ flex: 1, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: saving ? theme.warning : savedAt ? theme.success : theme.text3 }} />
          <Text style={{ color: theme.text3, fontSize: 12 }}>
            {saving ? t('loading') : savedAt ? `${t('autoSaved')} · ${timeAgoShort(savedAt, lang)}` : t('autoSaved')}
          </Text>
        </View>
        <IconBtn icon={isRTL ? 'arrow-redo' : 'arrow-undo'} onPress={undo} size={19} color={history.current.length > 1 ? theme.text2 : theme.text3} />
        <IconBtn icon={isRTL ? 'arrow-undo' : 'arrow-redo'} onPress={redo} size={19} color={future.current.length ? theme.text2 : theme.text3} />
        <IconBtn icon="sparkles" onPress={() => setShowAI(true)} size={19} color={theme.accent} />
        <IconBtn icon="ellipsis-horizontal" onPress={() => setShowMore(true)} size={19} />
      </View>

      {/* cover */}
      {cover ? (
        <Press onPress={() => setShowCover(true)} style={{ marginHorizontal: space.lg, marginTop: 4 }}>
          <View style={{ height: 110, borderRadius: radius.lg, overflow: 'hidden' }}>
            {cover.kind === 'color' ? (
              <View style={{ flex: 1, backgroundColor: cover.value }} />
            ) : (
              <Image source={{ uri: cover.value }} style={{ flex: 1 }} contentFit="cover" transition={180} />
            )}
          </View>
        </Press>
      ) : null}

      {/* title */}
      <View style={{ paddingHorizontal: space.lg, paddingTop: 12, paddingBottom: 4 }}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={t('placeholderTitle')}
          placeholderTextColor={theme.text3}
          style={{
            fontSize: 26, fontWeight: '800', color: theme.text, letterSpacing: -0.4,
            textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr', paddingVertical: 2,
          }}
        />
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          <Text style={{ color: theme.text3, fontSize: 11.5 }}>{formatDateTime(note.updatedAt, lang)}</Text>
          <Text style={{ color: theme.text3, fontSize: 11.5 }}>· {stats.words} {t('words')} · {stats.chars} {t('characters')}</Text>
          {stats.tasksTotal ? <Text style={{ color: theme.text3, fontSize: 11.5 }}>· {t('checklistProgress', { done: stats.tasksDone, total: stats.tasksTotal })}</Text> : null}
          <View style={{ flex: 1 }} />
          <Press onPress={() => setFontSize((f) => Math.max(13, Math.min(24, f - 1)))} scale={0.9}>
            <Text style={{ color: theme.text3, fontSize: 13, fontWeight: '700' }}>A−</Text>
          </Press>
          <Press onPress={() => setFontSize((f) => Math.max(13, Math.min(24, f + 1)))} scale={0.9}>
            <Text style={{ color: theme.text3, fontSize: 16, fontWeight: '700' }}>A+</Text>
          </Press>
          <Press onPress={() => setPreview((p) => !p)} scale={0.9}>
            <Ionicons name={preview ? 'create' : 'eye'} size={16} color={preview ? theme.accent : theme.text3} />
          </Press>
        </View>
        {tags.length ? (
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {tags.map((tag) => (
              <Chip key={tag} label={`#${tag}`} small onPress={() => { setTags(tags.filter((x) => x !== tag)); updateNote(note.id, { tags: tags.filter((x) => x !== tag) }); }} />
            ))}
          </View>
        ) : null}
      </View>

      {/* body */}
      <View style={{ flex: 1 }}>
        {preview ? (
          <ScrollView contentContainerStyle={{ paddingBottom: 80, paddingTop: 8 }}>
            <NoteBody blocks={blocks} fontSize={fontSize} onToggleTodo={(id) => setBlocks(blocks.map((b) => (b.id === id ? { ...b, checked: !b.checked } : b)))} />
          </ScrollView>
        ) : (
          <BlockEditor
            blocks={blocks}
            onChange={setBlocks}
            fontSize={fontSize}
            onPickImage={pickImage}
            onCreateTaskFromBlock={(block) => {
              const text = notePlainText({ ...(note as Note), title: block.text, blocks: [block] } as Note).trim();
              if (!text) return;
              createTask({ title: text.slice(0, 160), noteId: note.id });
              toast(t('taskFromNote'), 'success');
            }}
          />
        )}
      </View>

      {/* more sheet */}
      <Sheet visible={showMore} onClose={() => setShowMore(false)} title={t('more')}>
        <View style={{ gap: 9 }}>
          <Btn label={t('cover')} variant="secondary" icon="image" onPress={() => { setShowMore(false); setShowCover(true); }} block />
          <Btn label={t('tags')} variant="secondary" icon="pricetags" onPress={() => { setShowMore(false); setShowTags(true); }} block />
          <Btn label={t('moveToFolder')} variant="secondary" icon="folder" onPress={() => { setShowMore(false); setShowMove(true); }} block />
          <Btn label={t('exportAs')} variant="secondary" icon="download" onPress={() => { setShowMore(false); setShowExport(true); }} block />
          <Btn label={t('history')} variant="secondary" icon="time" onPress={() => { setShowMore(false); navigation.navigate('History', { noteId: note.id }); }} block />
          <Btn label={t('saveAsTemplate')} variant="secondary" icon="documents" onPress={() => { saveTemplate(title || t('untitled'), blocks); toast(t('templateSaved'), 'success'); setShowMore(false); }} block />
          <Btn label={t('duplicate')} variant="secondary" icon="copy" onPress={() => { const copy = duplicateNote(note.id); setShowMore(false); if (copy) toast(t('noteDuplicated'), 'success'); }} block />
          <Btn label={note.pinned ? t('unpin') : t('pin')} variant="secondary" icon="pin" onPress={() => { updateNote(note.id, { pinned: !note.pinned }); setShowMore(false); }} block />
          <Btn label={note.favorite ? t('favorites') : t('favorites')} variant="secondary" icon="heart" onPress={() => { updateNote(note.id, { favorite: !note.favorite }); setShowMore(false); }} block />
          <Btn label={note.archived ? t('unarchive') : t('archive')} variant="secondary" icon="archive" onPress={() => { updateNote(note.id, { archived: !note.archived }); setShowMore(false); }} block />
          <Btn label={t('import')} variant="secondary" icon="download" onPress={async () => {
            const file = await pickTextFile();
            if (file) {
              setBlocks(textToBlocks(file.text));
              if (!title) setTitle(file.name);
              toast(`${t('import')}: ${file.name}`, 'success');
            }
            setShowMore(false);
          }} block />
          <Btn label={t('delete')} variant="danger" icon="trash" onPress={() => {
            deleteNote(note.id);
            toast(t('movedToTrash'), 'info');
            setShowMore(false);
            navigation.goBack();
          }} block />
        </View>
      </Sheet>

      {/* cover sheet */}
      <Sheet visible={showCover} onClose={() => setShowCover(false)} title={t('cover')}>
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 10, textAlign: isRTL ? 'right' : 'left' }}>{t('chooseColor')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
          {coverColors.map((c) => (
            <Press key={c} onPress={() => { updateNote(note.id, { cover: { kind: 'color', value: c } }); }} scale={0.9}>
              <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: c, borderWidth: 2, borderColor: cover?.value === c ? theme.text : 'transparent' }} />
            </Press>
          ))}
        </View>
        <Btn label={t('removeCover')} variant="secondary" icon="trash" onPress={() => { updateNote(note.id, { cover: undefined }); setShowCover(false); }} block />
      </Sheet>

      {/* tags sheet */}
      <Sheet visible={showTags} onClose={() => setShowTags(false)} title={t('tags')}>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 7, flexWrap: 'wrap', marginBottom: 14 }}>
          {tags.map((tag) => (
            <Chip key={tag} label={`#${tag}`} small onPress={() => setTags(tags.filter((x) => x !== tag))} />
          ))}
          {!tags.length ? <Text style={{ color: theme.text3, fontSize: 13 }}>{t('none')}</Text> : null}
        </View>
        <Field
          label={t('addTag')}
          value={tagInput}
          onChangeText={setTagInput}
          placeholder={t('addTag')}
          returnKeyType="done"
          onSubmitEditing={() => {
            const clean = tagInput.trim().replace(/^#/, '');
            if (clean && !tags.includes(clean)) setTags([...tags, clean]);
            setTagInput('');
          }}
        />
        <View style={{ height: 14 }} />
        <Btn label={t('save')} icon="checkmark" onPress={() => { updateNote(note.id, { tags }); setShowTags(false); }} />
      </Sheet>

      {/* move sheet */}
      <Sheet visible={showMove} onClose={() => setShowMove(false)} title={t('moveToFolder')}>
        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 7 }}>
          <Press onPress={() => { updateNote(note.id, { folderId: null }); setShowMove(false); toast(t('moveNoteDone'), 'success'); }} scale={0.98}>
            <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
              <Ionicons name="documents" size={15} color={theme.text3} />
              <Text style={{ flex: 1, color: theme.text, fontSize: 14 }}>{t('allNotes')}</Text>
              {!note.folderId ? <Ionicons name="checkmark" size={15} color={theme.success} /> : null}
            </View>
          </Press>
          {Object.values(data.folders).map((folder) => (
            <Press key={folder.id} onPress={() => { updateNote(note.id, { folderId: folder.id }); setShowMove(false); toast(t('moveNoteDone'), 'success'); }} scale={0.98}>
              <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
                <Ionicons name={folder.icon as keyof typeof Ionicons.glyphMap} size={15} color={folder.color} />
                <Text style={{ flex: 1, color: theme.text, fontSize: 14 }}>{folder.name}</Text>
                {note.folderId === folder.id ? <Ionicons name="checkmark" size={15} color={theme.success} /> : null}
              </View>
            </Press>
          ))}
          {!Object.keys(data.folders).length ? <Text style={{ color: theme.text3, fontSize: 13, textAlign: 'center', padding: 16 }}>{t('noFolders')}</Text> : null}
        </ScrollView>
      </Sheet>

      {/* export sheet */}
      <Sheet visible={showExport} onClose={() => setShowExport(false)} title={t('exportAs')}>
        <View style={{ gap: 9 }}>
          <Btn label={t('exportPdf')} variant="secondary" icon="document-text" block onPress={async () => {
            const folder = note.folderId ? data.folders[note.folderId] : undefined;
            const res = await exportNotePdf({ ...note, title, blocks } as Note, isRTL ? 'rtl' : 'ltr', folder?.name);
            if (res.ok) toast('PDF ✓', 'success'); else toast(res.message, 'error');
          }} />
          <Btn label={t('exportMd')} variant="secondary" icon="code-slash" block onPress={async () => {
            const res = await exportNote({ ...note, title, blocks } as Note, 'md');
            toast(res.ok ? res.message : res.message, res.ok ? 'success' : 'error');
          }} />
          <Btn label={t('exportTxt')} variant="secondary" icon="text" block onPress={async () => {
            const res = await exportNote({ ...note, title, blocks } as Note, 'txt');
            toast(res.ok ? res.message : res.message, res.ok ? 'success' : 'error');
          }} />
          <Btn label={t('print')} variant="secondary" icon="print" block onPress={async () => {
            const folder = note.folderId ? data.folders[note.folderId] : undefined;
            await printNote({ ...note, title, blocks } as Note, isRTL ? 'rtl' : 'ltr', folder?.name);
          }} />
          <Btn label={t('share')} variant="secondary" icon="share-social" block onPress={async () => {
            await shareText(title || 'ASG Notes', noteBodyText({ ...note, title, blocks } as Note));
          }} />
          <Btn label={t('shareLink')} icon="link" block onPress={async () => {
            updateNote(note.id, { title, blocks });
            const link = encodeShareLink({ ...note, title, blocks } as Note);
            await Clipboard.setStringAsync(link);
            toast(t('linkCopied'), 'success');
          }} />
          <Btn label={t('copy')} variant="secondary" icon="copy" block onPress={async () => {
            await Clipboard.setStringAsync(notePlainText({ ...note, title, blocks } as Note));
            toast(t('copied'), 'success');
          }} />
        </View>
      </Sheet>

      {/* AI sheet */}
      <Sheet visible={showAI} onClose={() => setShowAI(false)} title={t('aiTitle')}>
        <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ paddingBottom: 20 }} keyboardShouldPersistTaps="handled">
          <AIPanel
            initialNote={note}
            notes={Object.values(data.notes).filter((n) => !n.trashed)}
            compact
            onInsert={(text) => {
              setBlocks([...blocks, ...textToBlocks(text)]);
              updateNote(note.id, { title, blocks: [...blocks, ...textToBlocks(text)], tags });
              setShowAI(false);
              toast(t('aiInsert'), 'success');
            }}
            onReplace={(text) => {
              setBlocks(textToBlocks(text));
              updateNote(note.id, { title, blocks: textToBlocks(text), tags });
              setShowAI(false);
              toast(t('aiReplace'), 'success');
            }}
            onCreateTasks={(items) => {
              for (const item of items) createTask({ ...item, noteId: note.id });
              toast(t('aiTasksCreated', { n: items.length }), 'success');
              setShowAI(false);
            }}
            onApplyTitle={(newTitle) => {
              setTitle(newTitle);
              updateNote(note.id, { title: newTitle });
              toast(t('templateSaved'), 'success');
            }}
          />
        </ScrollView>
      </Sheet>
    </View>
  );
}
