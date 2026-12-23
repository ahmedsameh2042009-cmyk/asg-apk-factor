import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, LayoutAnimation, Platform, ScrollView, StyleProp, Text, TextInput,
  TextStyle, View,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Block, BlockType } from '../types';
import { activeMarksAt, applyMark, clearFormatting, insertLinkMarkup, type MarkKind } from '../lib/markup';
import { newBlock, tableBlock } from '../lib/noteUtils';
import { formatDateTime } from '../lib/util';
import { highlightColors, radius, space, textColors } from '../theme';
import { Btn, Chip, Field, IconBtn, Press, Sheet, Spinner, useRTL } from './ui';
import { NoteBody } from './NoteBody';

interface Props {
  blocks: Block[];
  onChange: (blocks: Block[]) => void;
  fontSize: number;
  onPickImage: (cb: (uri: string | null) => void) => void;
  onCreateTaskFromBlock?: (block: Block) => void;
  editable?: boolean;
}

const CODE_FONT = 'monospace';

export function BlockEditor({ blocks, onChange, fontSize, onPickImage, onCreateTaskFromBlock, editable = true }: Props) {
  const { theme } = useApp();
  const { t, lang, isRTL } = useI18n();
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [showColors, setShowColors] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [showImage, setShowImage] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [menuBlock, setMenuBlock] = useState<Block | null>(null);
  const [busyImage, setBusyImage] = useState(false);

  const refs = useRef<Record<string, TextInput | null>>({});
  const blocksRef = useRef<Block[]>(blocks);
  blocksRef.current = blocks;

  const update = useCallback((next: Block[]) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onChange(next);
  }, [onChange]);

  const setBlock = useCallback((id: string, patch: Partial<Block>) => {
    update(blocksRef.current.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }, [update]);

  const focusBlock = useCallback((id: string, caret?: number) => {
    setFocusedId(id);
    const input = refs.current[id];
    if (!input) return;
    setTimeout(() => {
      try {
        if (caret !== undefined) input.setNativeProps?.({ selection: { start: caret, end: caret } });
        input.focus();
      } catch { /* ignore */ }
    }, 15);
  }, []);

  const insertBlockAfter = useCallback((id: string, block: Block, caretAtStart = true) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    const next = [...blocksRef.current];
    if (idx === -1) next.push(block);
    else next.splice(idx + 1, 0, block);
    update(next);
    focusBlock(block.id, caretAtStart ? 0 : block.text.length);
  }, [update, focusBlock]);

  const splitBlock = useCallback((id: string, caret: number) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    if (idx === -1) return;
    const source = blocksRef.current[idx];
    const before = source.text.slice(0, caret).replace(/\n/g, '');
    const after = source.text.slice(caret).replace(/\n/g, '');
    let nextType: BlockType = source.type;
    if (source.type.startsWith('h')) nextType = 'p';
    const fresh: Block = { id: newBlock('p').id, type: nextType, text: after };
    if (nextType === 'todo') fresh.checked = false;
    const next = [...blocksRef.current];
    next[idx] = { ...source, text: before };
    next.splice(idx + 1, 0, fresh);
    update(next);
    focusBlock(fresh.id, 0);
  }, [update, focusBlock]);

  const mergeBack = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    if (idx <= 0) return;
    const prev = blocksRef.current[idx - 1];
    const cur = blocksRef.current[idx];
    if (prev.type === 'image' || prev.type === 'table' || prev.type === 'divider') return;
    const next = [...blocksRef.current];
    next[idx - 1] = { ...prev, text: prev.text + cur.text };
    next.splice(idx, 1);
    update(next);
    focusBlock(prev.id, prev.text.length);
  }, [update, focusBlock]);

  const changeType = useCallback((id: string, type: BlockType) => {
    if (!id) return;
    setBlock(id, { type, ...(type === 'todo' ? { checked: false } : {}) });
    setTimeout(() => focusBlock(id), 60);
  }, [setBlock, focusBlock]);

  const applyToFocused = useCallback((kind: MarkKind, value?: string) => {
    const id = focusedId;
    if (!id) return;
    const block = blocksRef.current.find((b) => b.id === id);
    if (!block) return;
    const res = applyMark(block.text, selection.start, selection.end, kind, value);
    if (res.text === block.text) return;
    setBlock(id, { text: res.text });
    setTimeout(() => {
      refs.current[id]?.setNativeProps?.({ selection: { start: res.start, end: res.end } });
      setSelection({ start: res.start, end: res.end });
    }, 25);
  }, [focusedId, selection, setBlock]);

  const clearFormatAt = useCallback(() => {
    const id = focusedId;
    if (!id) return;
    const block = blocksRef.current.find((b) => b.id === id);
    if (!block) return;
    const res = clearFormatting(block.text, selection.start, selection.end);
    setBlock(id, { text: res.text });
  }, [focusedId, selection, setBlock]);

  const insertDateBlock = useCallback(() => {
    const stamp = formatDateTime(Date.now(), lang);
    const id = focusedId || blocksRef.current[blocksRef.current.length - 1]?.id;
    if (!id) return;
    const block = blocksRef.current.find((b) => b.id === id);
    if (block && (block.type === 'p' || block.type === 'quote') && !block.text) {
      setBlock(id, { text: stamp });
    } else {
      insertBlockAfter(id, newBlock('p', stamp));
    }
  }, [focusedId, setBlock, insertBlockAfter, lang]);

  const active = useMemo(() => {
    if (!focusedId) return new Set<string>();
    const block = blocks.find((b) => b.id === focusedId);
    if (!block) return new Set<string>();
    return new Set(activeMarksAt(block.text, selection.end).map((m) => m.kind));
  }, [focusedId, selection, blocks]);

  const lastId = blocks[blocks.length - 1]?.id || '';
  const targetId = () => focusedId || lastId;

  const tool = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, isActive?: boolean) => (
    <Press key={label} onPress={onPress} scale={0.9} accessibilityLabel={label} testID={`tool-${label}`}>
      <View style={{
        width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
        backgroundColor: isActive ? theme.accentSoft : theme.card,
        borderWidth: 1, borderColor: isActive ? theme.accent : theme.border,
      }}>
        <Ionicons name={icon} size={17} color={isActive ? theme.accent : theme.text2} />
      </View>
    </Press>
  );

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}>
        <ScrollView contentContainerStyle={{ paddingBottom: 60 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {blocks.map((block, index) => (
            <BlockRow
              key={block.id}
              block={block}
              index={index}
              fontSize={fontSize}
              editable={editable}
              focused={focusedId === block.id}
              registerRef={(ref) => { refs.current[block.id] = ref; }}
              onFocus={() => setFocusedId(block.id)}
              onSelectionChange={(s) => setSelection(s)}
              onChangeText={(text) => {
                if (text.includes('\n')) {
                  const nl = text.indexOf('\n');
                  setBlock(block.id, { text: text.slice(0, nl) });
                  setTimeout(() => splitBlock(block.id, nl), 30);
                } else {
                  setBlock(block.id, { text });
                }
              }}
              onKeyPress={(key) => {
                if (key === 'Backspace' && block.text === '' && index > 0) mergeBack(block.id);
              }}
              onToggleTodo={() => setBlock(block.id, { checked: !block.checked })}
              onMenu={() => setMenuBlock(block)}
              onCellChange={(r, c, v) => {
                const rows = (block.meta?.rows || []).map((row) => [...row]);
                while (rows.length <= r) rows.push(new Array(cols(rows)).fill(''));
                while (rows[r].length <= c) rows[r].push('');
                rows[r][c] = v;
                setBlock(block.id, { meta: { ...block.meta, rows } });
              }}
              onAddRow={() => {
                const rows = (block.meta?.rows || []).map((row) => [...row]);
                rows.push(new Array(cols(rows)).fill(''));
                setBlock(block.id, { meta: { ...block.meta, rows } });
              }}
              onAddCol={() => {
                const rows = (block.meta?.rows || []).map((row) => [...row, '']);
                setBlock(block.id, { meta: { ...block.meta, rows } });
              }}
            />
          ))}
          {editable ? (
            <Press onPress={() => {
              const last = blocksRef.current[blocksRef.current.length - 1];
              if (last && last.type === 'p' && !last.text) focusBlock(last.id);
              else if (last) insertBlockAfter(last.id, newBlock('p'));
              else update([newBlock('p')]);
            }} style={{ paddingVertical: 30, paddingHorizontal: space.lg, alignItems: 'flex-start' }}>
              <Ionicons name="add" size={20} color={theme.text3} />
            </Press>
          ) : null}
        </ScrollView>

        {editable ? (
          <View style={{ borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.bgSoft, paddingBottom: Platform.OS === 'web' ? 8 : 16, paddingTop: 8 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, gap: 7, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
              {tool('text', t('paragraph'), () => changeType(targetId(), 'p'))}
              {tool('expand', t('heading1'), () => changeType(targetId(), 'h1'))}
              {tool('contract', t('heading2'), () => changeType(targetId(), 'h2'))}
              {tool('list', t('bulletList'), () => changeType(targetId(), 'bullets'))}
              {tool('ellipsis-horizontal', t('numberList'), () => changeType(targetId(), 'numbers'))}
              {tool('checkbox', t('todoItem'), () => changeType(targetId(), 'todo'))}
              {tool('quote', t('quote'), () => changeType(targetId(), 'quote'))}
              {tool('code-slash', t('insertCode'), () => changeType(targetId(), 'code'))}
              <View style={{ width: 1, backgroundColor: theme.border, marginHorizontal: 3 }} />
              {tool('bold', t('bold'), () => applyToFocused('bold'), active.has('bold'))}
              {tool('italic', t('italic'), () => applyToFocused('italic'), active.has('italic'))}
              {tool('text', t('underline'), () => applyToFocused('underline'), active.has('underline'))}
              {tool('close', t('strikethrough'), () => applyToFocused('strike'), active.has('strike'))}
              {tool('color-palette', t('highlight'), () => setShowColors(true), active.has('highlight'))}
              {tool('link', t('insertLink'), () => {
                const b = blocksRef.current.find((x) => x.id === focusedId);
                setLinkText(b ? b.text.slice(selection.start, selection.end) : '');
                setLinkUrl('https://');
                setShowLink(true);
              }, active.has('link'))}
              {tool('image', t('insertImage'), () => setShowImage(true))}
              {tool('grid', t('insertTable'), () => insertBlockAfter(targetId(), tableBlock()))}
              {tool('remove', t('insertDivider'), () => insertBlockAfter(targetId(), newBlock('divider')))}
              {tool('calendar-clear', t('insertDate'), insertDateBlock)}
            </ScrollView>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <Sheet visible={showColors} onClose={() => setShowColors(false)} title={t('textColor')}>
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('highlight')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
          {highlightColors.map((c) => (
            <Press key={c} onPress={() => { applyToFocused('highlight', c); setShowColors(false); }} scale={0.9}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c, borderWidth: 1, borderColor: theme.border }} />
            </Press>
          ))}
        </View>
        <Text style={{ color: theme.text2, fontSize: 13, fontWeight: '700', marginBottom: 8, textAlign: isRTL ? 'right' : 'left' }}>{t('textColor')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {textColors.map((c) => (
            <Press key={c} onPress={() => { applyToFocused('color', c); setShowColors(false); }} scale={0.9}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c, borderWidth: 1, borderColor: theme.border }} />
            </Press>
          ))}
        </View>
        <View style={{ marginTop: 18 }}>
          <Btn label={t('clearFormat')} variant="secondary" icon="refresh" onPress={() => { clearFormatAt(); setShowColors(false); }} block />
        </View>
      </Sheet>

      <Sheet visible={showLink} onClose={() => setShowLink(false)} title={t('insertLink')}>
        <Field label={t('linkText')} value={linkText} onChangeText={setLinkText} placeholder={t('linkText')} />
        <View style={{ height: 12 }} />
        <Field label={t('linkUrl')} value={linkUrl} onChangeText={setLinkUrl} placeholder="https://" keyboardType="url" autoCapitalize="none" />
        <View style={{ height: 16 }} />
        <Btn label={t('insertLink')} icon="link" onPress={() => {
          const id = focusedId;
          setShowLink(false);
          if (!id) return;
          const block = blocksRef.current.find((b) => b.id === id);
          if (!block) return;
          let url = linkUrl.trim();
          if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/+/, '')}`;
          const label = linkText.trim() || url.replace(/^https?:\/\//, '');
          const res = insertLinkMarkup(block.text, selection.start, label, url);
          setBlock(id, { text: res.text });
        }} />
      </Sheet>

      <Sheet visible={showImage} onClose={() => { setShowImage(false); setBusyImage(false); }} title={t('insertImage')}>
        {busyImage ? <Spinner /> : (
          <View>
            <Field label={t('imageUrl')} value={imageUrl} onChangeText={setImageUrl} placeholder="https://" keyboardType="url" autoCapitalize="none" />
            <View style={{ height: 12 }} />
            <Field label={t('imageCaption')} value={imageCaption} onChangeText={setImageCaption} />
            <View style={{ height: 16, flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10 }}>
              <Btn label={t('add')} icon="add" onPress={() => {
                if (!/^https?:\/\//i.test(imageUrl.trim())) return;
                insertBlockAfter(targetId(), { ...newBlock('image'), meta: { uri: imageUrl.trim(), caption: imageCaption.trim() || undefined } });
                setImageUrl(''); setImageCaption(''); setShowImage(false);
              }} block />
              <Btn label={t('fromGallery')} variant="secondary" icon="image" onPress={() => {
                setBusyImage(true);
                onPickImage((uri) => {
                  setBusyImage(false);
                  if (!uri) { setShowImage(false); return; }
                  insertBlockAfter(targetId(), { ...newBlock('image'), meta: { uri, caption: imageCaption.trim() || undefined } });
                  setImageCaption(''); setShowImage(false);
                });
              }} block />
            </View>
          </View>
        )}
      </Sheet>

      <Sheet visible={!!menuBlock} onClose={() => setMenuBlock(null)} title={t('more')}>
        {menuBlock ? (
          <View style={{ gap: 8 }}>
            {(['p', 'h1', 'h2', 'h3', 'bullets', 'numbers', 'todo', 'quote', 'code'] as BlockType[]).map((type) => (
              <Press key={type} onPress={() => { changeType(menuBlock.id, type); setMenuBlock(null); }} scale={0.97}>
                <View style={{ paddingVertical: 11, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }}>
                  <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '600' }}>{typeLabel(type, t)}</Text>
                </View>
              </Press>
            ))}
            {onCreateTaskFromBlock ? (
              <Btn label={t('convertToTask')} variant="secondary" icon="checkbox" onPress={() => { onCreateTaskFromBlock(menuBlock); setMenuBlock(null); }} block />
            ) : null}
            <Btn label={t('duplicateBlock')} variant="secondary" icon="copy" onPress={() => {
              insertBlockAfter(menuBlock.id, { ...menuBlock, id: newBlock('p').id });
              setMenuBlock(null);
            }} block />
            <Btn label={t('deleteBlock')} variant="danger" icon="trash" onPress={() => {
              const next = blocksRef.current.filter((b) => b.id !== menuBlock.id);
              update(next.length ? next : [newBlock('p')]);
              setMenuBlock(null);
            }} block />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function cols(rows: string[][]): number {
  return rows.length ? Math.max(...rows.map((r) => r.length)) : 2;
}

function typeLabel(type: BlockType, t: (k: any) => string): string {
  switch (type) {
    case 'h1': return t('heading1');
    case 'h2': return t('heading2');
    case 'h3': return t('heading3');
    case 'bullets': return t('bulletList');
    case 'numbers': return t('numberList');
    case 'todo': return t('todoItem');
    case 'quote': return t('quote');
    case 'code': return t('insertCode');
    default: return t('paragraph');
  }
}

/* ------------------------------- one editable row ------------------------------- */

function BlockRow({
  block, index, fontSize, editable, focused, registerRef, onFocus, onSelectionChange,
  onChangeText, onKeyPress, onToggleTodo, onMenu, onCellChange, onAddRow, onAddCol,
}: {
  block: Block; index: number; fontSize: number; editable: boolean; focused: boolean;
  registerRef: (r: TextInput | null) => void;
  onFocus: () => void; onSelectionChange: (s: { start: number; end: number }) => void;
  onChangeText: (t: string) => void; onKeyPress: (k: string) => void;
  onToggleTodo: () => void; onMenu: () => void;
  onCellChange: (r: number, c: number, v: string) => void;
  onAddRow: () => void; onAddCol: () => void;
}) {
  const { theme } = useApp();
  const { t, isRTL } = useI18n();
  const align: TextStyle = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' };

  if (block.type === 'divider') {
    return (
      <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: space.lg, gap: 10 }}>
        <View style={{ flex: 1, height: 1.5, backgroundColor: theme.borderStrong, borderRadius: 1 }} />
        {editable ? <IconBtn icon="options" size={16} onPress={onMenu} /> : null}
      </View>
    );
  }

  if (block.type === 'image') {
    return (
      <View style={{ paddingHorizontal: space.lg, marginVertical: 8, gap: 4 }}>
        <Image source={{ uri: block.meta?.uri }} style={{ width: '100%', height: 200, borderRadius: radius.md, backgroundColor: theme.cardAlt }} contentFit="cover" transition={180} />
        {block.meta?.caption ? <Text style={{ color: theme.text3, fontSize: 12.5, ...align }}>{block.meta.caption}</Text> : null}
        {editable ? <IconBtn icon="options" size={15} onPress={onMenu} /> : null}
      </View>
    );
  }

  if (block.type === 'table') {
    const rows = block.meta?.rows || [];
    const colCount = cols(rows);
    return (
      <View style={{ paddingHorizontal: space.lg, marginVertical: 8 }}>
        <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: radius.md, overflow: 'hidden' }}>
          {rows.map((row, r) => (
            <View key={r} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', backgroundColor: r === 0 ? theme.cardAlt : theme.card, borderTopWidth: r === 0 ? 0 : 1, borderTopColor: theme.border }}>
              {Array.from({ length: colCount }).map((_, c) => (
                <TextInput
                  key={c}
                  value={row[c] ?? ''}
                  onChangeText={(v) => onCellChange(r, c, v)}
                  placeholder="—"
                  placeholderTextColor={theme.text3}
                  editable={editable}
                  style={{
                    flex: 1, minWidth: 78, paddingVertical: 8, paddingHorizontal: 10,
                    fontSize: fontSize - 2.5, color: r === 0 ? theme.text : theme.text2,
                    fontWeight: r === 0 ? '700' : '400', textAlign: isRTL ? 'right' : 'left',
                    borderLeftWidth: c === 0 ? 0 : 1, borderLeftColor: theme.border,
                  }}
                />
              ))}
            </View>
          ))}
        </View>
        {editable ? (
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8, marginTop: 8 }}>
            <Chip label={t('tableAddRow')} icon="add" onPress={onAddRow} small />
            <Chip label={t('tableAddCol')} icon="add" onPress={onAddCol} small />
            <IconBtn icon="options" size={15} onPress={onMenu} />
          </View>
        ) : null}
      </View>
    );
  }

  const styleFor = (): StyleProp<TextStyle> => {
    switch (block.type) {
      case 'h1': return { fontSize: fontSize + 8, fontWeight: '800', color: theme.text, letterSpacing: -0.3 };
      case 'h2': return { fontSize: fontSize + 4, fontWeight: '700', color: theme.text };
      case 'h3': return { fontSize: fontSize + 1.5, fontWeight: '700', color: theme.text2 };
      case 'quote': return { fontSize, color: theme.text2, fontStyle: 'italic' };
      case 'code': return { fontSize: fontSize - 2.5, color: theme.codeText, fontFamily: CODE_FONT };
      default: return { fontSize, color: theme.text };
    }
  };

  const bodyStyle = styleFor();

  const gutter = () => {
    if (block.type === 'todo') {
      return (
        <Press onPress={onToggleTodo} scale={0.85} style={{ marginTop: fontSize * 0.4 }}>
          <View style={{
            width: 20, height: 20, borderRadius: 6, borderWidth: 1.8,
            borderColor: block.checked ? theme.accent : theme.borderStrong,
            backgroundColor: block.checked ? theme.accent : 'transparent',
            alignItems: 'center', justifyContent: 'center',
          }}>
            {block.checked ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
          </View>
        </Press>
      );
    }
    if (block.type === 'bullets') {
      return <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent, marginTop: fontSize * 0.65, marginHorizontal: 6 }} />;
    }
    if (block.type === 'numbers') {
      return <Text style={{ color: theme.accent, fontSize: fontSize - 1, fontWeight: '700', marginTop: 5, minWidth: 18 }}>{index + 1}.</Text>;
    }
    if (block.type === 'quote') {
      return <View style={{ width: 3, borderRadius: 2, backgroundColor: theme.accent, marginTop: 4, alignSelf: 'stretch' }} />;
    }
    return null;
  };

  return (
    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', paddingHorizontal: space.lg, paddingVertical: 2, minHeight: 34, alignItems: 'flex-start', gap: 8 }}>
      {gutter()}
      <View style={{ flex: 1, ...(block.type === 'quote' ? { backgroundColor: theme.cardAlt, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 } : {}) }}>
        {editable && focused ? (
          <TextInput
            ref={registerRef}
            value={block.text}
            onChangeText={onChangeText}
            onFocus={onFocus}
            onSelectionChange={(e) => onSelectionChange(e.nativeEvent.selection)}
            onKeyPress={(e) => onKeyPress(e.nativeEvent.key)}
            multiline
            placeholder={block.type === 'code' ? '// code' : t('placeholderBlock')}
            placeholderTextColor={theme.text3}
            style={[bodyStyle, align, { paddingVertical: 4 }]}
            autoCapitalize={block.type === 'code' ? 'none' : 'sentences'}
            autoCorrect={block.type !== 'code'}
            spellCheck={block.type !== 'code'}
          />
        ) : (
          <View style={{ paddingVertical: 4 }}>
            {block.text ? (
              <NoteBody blocks={[block]} fontSize={fontSize} onToggleTodo={onToggleTodo} />
            ) : (
              <Text style={{ color: theme.text3, fontSize: (bodyStyle as TextStyle).fontSize || fontSize, ...align }}>
                {editable ? t('placeholderBlock') : ''}
              </Text>
            )}
          </View>
        )}
      </View>
      {editable && focused ? <IconBtn icon="options" size={15} onPress={onMenu} style={{ marginTop: 4, opacity: 0.75 }} /> : null}
    </View>
  );
}
