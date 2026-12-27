import { StyleSheet, Text, View } from 'react-native';

type Block = { kind: 'paragraph' | 'ordered' | 'unordered'; items: string[]; start?: number };

export function parseAnswerBlocks(text: string): Block[] {
  const separated = text
    .replace(/([^\n])\s+(?=\d+[.)]\s+)/g, '$1\n')
    .replace(/([^\n])\s+(?=[•‣▪]\s+)/g, '$1\n')
    .replace(/([^\n])\s+(?=[-*]\s+)/g, '$1\n');
  const blocks: Block[] = [];
  for (const rawLine of separated.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const ordered = line.match(/^(\d+)[.)]\s+(.+)$/);
    const unordered = line.match(/^(?:[-*•‣▪])\s+(.+)$/);
    const kind = ordered ? 'ordered' : unordered ? 'unordered' : 'paragraph';
    const body = ordered?.[2] ?? unordered?.[1] ?? line;
    const previous = blocks[blocks.length - 1];
    if (kind !== 'paragraph' && previous?.kind === kind) previous.items.push(body);
    else blocks.push({ kind, items: [body], ...(ordered ? { start: Number(ordered[1]) } : {}) });
  }
  return blocks;
}

export default function FormattedAnswer({ text, style }: { text: string; style?: object }) {
  const blocks = parseAnswerBlocks(text);
  return <View style={styles.container}>{blocks.map((block, index) => block.kind === 'paragraph'
    ? <Text key={index} style={style}>{block.items[0]}</Text>
    : <View key={index} style={styles.list}>{block.items.map((item, itemIndex) => <View key={itemIndex} style={styles.item}><Text style={[style, styles.marker]}>{block.kind === 'ordered' ? `${(block.start ?? 1) + itemIndex}.` : '•'}</Text><Text style={[style, styles.itemText]}>{item}</Text></View>)}</View>)}</View>;
}

const styles = StyleSheet.create({ container: { gap: 8 }, list: { gap: 7 }, item: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 }, marker: { minWidth: 18, fontWeight: '700' }, itemText: { flex: 1 } });
