import React from 'react';
import { Pressable, StyleProp, Text, TextStyle, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { FormattedText } from './FormattedText';
import { Ionicons, Press, useRTL } from './ui';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';
import type { Block } from '../types';
import { radius, space } from '../theme';

const codeFont = 'monospace';

/** Read-only, fully formatted rendering of a note's blocks. */
export function NoteBody({
  blocks,
  fontSize,
  onToggleTodo,
  onLink,
  width,
}: {
  blocks: Block[];
  fontSize: number;
  onToggleTodo?: (id: string) => void;
  onLink?: (url: string) => void;
  width?: number;
}) {
  const { theme } = useApp();
  const { isRTL } = useRTL();
  const align: TextStyle = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' };

  let counter = 0;
  return (
    <View style={{ gap: 4 }}>
      {blocks.map((block, index) => {
        if (block.type === 'numbers') counter++;
        else counter = 0;
        return (
          <BlockView
            key={block.id + ':' + index}
            block={block}
            index={index}
            number={counter}
            fontSize={fontSize}
            align={align}
            theme={theme}
            isRTL={isRTL}
            onToggleTodo={onToggleTodo}
            onLink={onLink}
            width={width}
          />
        );
      })}
    </View>
  );
}

function BlockView({
  block, index, number, fontSize, align, theme, isRTL, onToggleTodo, onLink, width,
}: {
  block: Block; index: number; number: number; fontSize: number;
  align: TextStyle; theme: ReturnType<typeof useApp>['theme']; isRTL: boolean;
  onToggleTodo?: (id: string) => void; onLink?: (url: string) => void; width?: number;
}) {
  const body = fontSize;
  switch (block.type) {
    case 'h1':
      return <FormattedText text={block.text} style={{ fontSize: body + 8, fontWeight: '800', color: theme.text, lineHeight: (body + 8) * 1.35, letterSpacing: -0.3, ...align }} />;
    case 'h2':
      return <FormattedText text={block.text} style={{ fontSize: body + 4, fontWeight: '700', color: theme.text, lineHeight: (body + 4) * 1.35, ...align }} />;
    case 'h3':
      return <FormattedText text={block.text} style={{ fontSize: body + 1.5, fontWeight: '700', color: theme.text2, ...align }} />;
    case 'quote':
      return (
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', marginVertical: 6 }}>
          <View style={{ width: 3, borderRadius: 2, backgroundColor: theme.accent, marginHorizontal: isRTL ? 0 : 8 }} />
          <View style={{ flex: 1, paddingHorizontal: 8 }}>
            <FormattedText text={block.text} style={{ fontSize: body, color: theme.text2, fontStyle: 'italic', lineHeight: body * 1.7, ...align }} />
          </View>
        </View>
      );
    case 'code':
      return (
        <View style={{ backgroundColor: theme.codeBg, borderRadius: radius.md, borderWidth: 1, borderColor: theme.border, padding: 12, marginVertical: 6 }}>
          <Text style={{ color: theme.codeText, fontFamily: codeFont, fontSize: body - 2.5, lineHeight: (body - 2.5) * 1.5, ...align }}>{block.text}</Text>
        </View>
      );
    case 'divider':
      return <View style={{ height: 1, backgroundColor: theme.borderStrong, marginVertical: 14, borderRadius: 1 }} />;
    case 'image':
      return (
        <View style={{ marginVertical: 8 }}>
          <Image source={{ uri: block.meta?.uri }} style={{ width: width || '100%', height: 190, borderRadius: radius.md, backgroundColor: theme.cardAlt }} contentFit="cover" transition={180} />
          {block.meta?.caption ? (
            <Text style={{ color: theme.text3, fontSize: 12.5, marginTop: 5, ...align }}>{block.meta.caption}</Text>
          ) : null}
        </View>
      );
    case 'table':
      return <TableView rows={block.meta?.rows || []} fontSize={body} theme={theme} isRTL={isRTL} />;
    case 'todo':
      return (
        <Pressable onPress={() => onToggleTodo?.(block.id)} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 3 }}>
          <View style={{
            width: 19, height: 19, borderRadius: 6, borderWidth: 1.8, marginTop: 3,
            borderColor: block.checked ? theme.accent : theme.borderStrong,
            backgroundColor: block.checked ? theme.accent : 'transparent', alignItems: 'center', justifyContent: 'center',
          }}>
            {block.checked ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <FormattedText text={block.text} style={{ fontSize: body, color: block.checked ? theme.text3 : theme.text, lineHeight: body * 1.7, textDecorationLine: block.checked ? 'line-through' : 'none', ...align }} />
          </View>
        </Pressable>
      );
    case 'bullets':
      return (
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'flex-start', gap: 9, paddingVertical: 2 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.accent, marginTop: body * 0.65 }} />
          <View style={{ flex: 1 }}>
            <FormattedText text={block.text} style={{ fontSize: body, color: theme.text, lineHeight: body * 1.7, ...align }} />
          </View>
        </View>
      );
    case 'numbers':
      return (
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'flex-start', gap: 9, paddingVertical: 2 }}>
          <Text style={{ color: theme.accent, fontSize: body - 1, fontWeight: '700', marginTop: 2, minWidth: 16, textAlign: 'center' }}>{number}.</Text>
          <View style={{ flex: 1 }}>
            <FormattedText text={block.text} style={{ fontSize: body, color: theme.text, lineHeight: body * 1.7, ...align }} />
          </View>
        </View>
      );
    default:
      if (!block.text) return <View style={{ height: 8 }} />;
      return <FormattedText text={block.text} style={{ fontSize: body, color: theme.text, lineHeight: body * 1.75, ...align }} onLink={onLink} />;
  }
}

export function TableView({ rows, fontSize, theme, isRTL, onCellChange, editable }: {
  rows: string[][]; fontSize: number; theme: ReturnType<typeof useApp>['theme']; isRTL: boolean;
  onCellChange?: (r: number, c: number, v: string) => void; editable?: boolean;
}) {
  if (!rows.length) return null;
  const cols = Math.max(...rows.map((r) => r.length));
  return (
    <View style={{ borderWidth: 1, borderColor: theme.border, borderRadius: radius.md, overflow: 'hidden', marginVertical: 8 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', backgroundColor: r === 0 ? theme.cardAlt : theme.card, borderTopWidth: r === 0 ? 0 : 1, borderTopColor: theme.border }}>
          {Array.from({ length: cols }).map((_, c) => {
            const cell = row[c] ?? '';
            return (
              <View key={c} style={{ flex: 1, borderLeftWidth: c === 0 ? 0 : 1, borderLeftColor: theme.border, paddingVertical: 8, paddingHorizontal: 10, minWidth: 70 }}>
                <Text style={{ fontSize: fontSize - 2, color: r === 0 ? theme.text : theme.text2, fontWeight: r === 0 ? '700' : '400', textAlign: isRTL ? 'right' : 'left' }}>
                  {cell}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
