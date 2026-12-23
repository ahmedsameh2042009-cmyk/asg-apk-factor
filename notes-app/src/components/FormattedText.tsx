import React from 'react';
import { Linking, StyleProp, Text, TextStyle, View } from 'react-native';
import { parseInline, type Span } from '../lib/markup';
import { useApp } from '../store/AppContext';
import { useI18n } from '../i18n';

export function spanStyle(span: Span, base: TextStyle, theme: ReturnType<typeof useApp>['theme']): TextStyle {
  return {
    ...base,
    ...(span.bold ? { fontWeight: '700' as const } : {}),
    ...(span.italic ? { fontStyle: 'italic' as const } : {}),
    ...(span.underline ? { textDecorationLine: 'underline' as const } : {}),
    ...(span.strike ? { textDecorationLine: 'line-through' as const } : {}),
    ...(span.underline && span.strike ? { textDecorationLine: 'underline line-through' as const } : {}),
    ...(span.highlight ? { backgroundColor: span.highlight } : {}),
    ...(span.color ? { color: span.color } : {}),
    ...(span.code
      ? {
          fontFamily: 'inherit',
          backgroundColor: theme.codeBg,
          color: theme.codeText,
          fontSize: (base.fontSize || 16) - 1.5,
          borderRadius: 4,
          overflow: 'hidden' as const,
        }
      : {}),
  };
}

/** Renders inline markup as styled <Text> runs; links open on tap. */
export function FormattedText({
  text,
  style,
  numberOfLines,
  onLink,
}: {
  text: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  onLink?: (url: string) => void;
}) {
  const { theme } = useApp();
  const i18n = useI18n();
  const spans = parseInline(text);
  const flat = React.useMemo(() => require('react-native').StyleSheet.flatten(style) || {}, [style]);
  if (!text) return null;
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {spans.map((span, i) =>
        span.link ? (
          <Text
            key={i}
            style={spanStyle(span, flat, theme)}
            onPress={() => {
              if (onLink) onLink(span.link!);
              else Linking.openURL(span.link!).catch(() => undefined);
            }}
            accessibilityRole="link"
          >
            {span.text}
          </Text>
        ) : (
          <Text key={i} style={spanStyle(span, flat, theme)}>{span.text}</Text>
        ),
      )}
    </Text>
  );
}

export function PlainText({ text, style, numberOfLines }: { text: string; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const i18n = useI18n();
  const { stripInline } = require('../lib/markup');
  return <Text style={style} numberOfLines={numberOfLines}>{stripInline(text)}</Text>;
}
