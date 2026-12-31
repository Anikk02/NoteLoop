import { StyleSheet, Text, View } from 'react-native';

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'ordered' | 'unordered'; items: string[]; start?: number };

type InlineRun = { text: string; bold?: boolean; italic?: boolean };

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ', T: 'ᵀ',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎', a: 'ₐ', e: 'ₑ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', m: 'ₘ', n: 'ₙ', t: 'ₜ', v: 'ᵥ', x: 'ₓ',
};

function formatMathSegment(math: string): string {
  return math
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1) / ($2)')
    .replace(/\\sqrt\{([^{}]+)\}/g, '√($1)')
    .replace(/\\text\{([^{}]+)\}/g, '$1')
    .replace(/\\mathbf\{([^{}]+)\}/g, '$1')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\leq?/g, '≤')
    .replace(/\\geq?/g, '≥')
    .replace(/\\neq?/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\infty/g, '∞')
    .replace(/\\sum/g, 'Σ')
    .replace(/\\prod/g, 'Π')
    .replace(/\\int/g, '∫')
    .replace(/\\partial/g, '∂')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\pi/g, 'π')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\(?:to|rightarrow)/g, '→')
    .replace(/\\leftarrow/g, '←')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\in\b/g, '∈')
    .replace(/\\ldots|\\dots/g, '…')
    .replace(/\^\{([^{}]+)\}/g, (_, exp: string) => [...exp].map((ch) => SUPERSCRIPTS[ch] ?? ch).join(''))
    .replace(/\^([0-9+\-=()niT])/g, (_, ch: string) => SUPERSCRIPTS[ch] ?? `^${ch}`)
    .replace(/_\{([^{}]+)\}/g, (_, sub: string) => [...sub].map((ch) => SUBSCRIPTS[ch] ?? ch).join(''))
    .replace(/_([0-9+\-=()aeijkmnrtvx])/g, (_, ch: string) => SUBSCRIPTS[ch] ?? `_${ch}`)
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMathText(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) => formatMathSegment(math))
    .replace(/\$([^$\n]+?)\$/g, (_, math: string) => formatMathSegment(math));
}

export function parseInlineRuns(text: string): InlineRun[] {
  const cleaned = cleanMathText(text);
  const runs: InlineRun[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(cleaned)) !== null) {
    if (match.index > lastIndex) runs.push({ text: cleaned.slice(lastIndex, match.index) });
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) runs.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith('*') && token.endsWith('*')) runs.push({ text: token.slice(1, -1), italic: true });
    else if (token.startsWith('`') && token.endsWith('`')) runs.push({ text: token.slice(1, -1), bold: true });
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < cleaned.length) runs.push({ text: cleaned.slice(lastIndex) });
  return runs.length ? runs : [{ text: cleaned }];
}

export function parseAnswerBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line || /^[-*_]{3,}$/.test(line)) continue;
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2].replace(/\*\*/g, '').trim() });
      continue;
    }
    const ordered = line.match(/^(\d+)[.)]\s+(.+)$/);
    const unordered = line.match(/^(?:[-*•‣▪])\s+(.+)$/);
    if (ordered || unordered) {
      const kind = ordered ? 'ordered' : 'unordered';
      const body = ordered?.[2] ?? unordered?.[1] ?? line;
      const previous = blocks[blocks.length - 1];
      if (previous && previous.kind === kind) previous.items.push(body);
      else blocks.push({ kind, items: [body], ...(ordered ? { start: Number(ordered[1]) } : {}) });
      continue;
    }
    blocks.push({ kind: 'paragraph', text: line });
  }
  return blocks;
}

export function markdownToPlainText(text: string): string {
  const blocks = parseAnswerBlocks(text);
  return blocks
    .flatMap((block) => {
      if (block.kind === 'heading') return [cleanMathText(block.text)];
      if (block.kind === 'paragraph') return [parseInlineRuns(block.text).map((run) => run.text).join('')];
      return block.items.map((item, index) => {
        const prefix = block.kind === 'ordered' ? `${(block.start ?? 1) + index}.` : '•';
        return `${prefix} ${parseInlineRuns(item).map((run) => run.text).join('')}`;
      });
    })
    .join('\n')
    .trim();
}

function RichText({ text, style }: { text: string; style?: object }) {
  const runs = parseInlineRuns(text);
  return (
    <Text style={style}>
      {runs.map((run, index) => (
        <Text key={index} style={[run.bold && styles.bold, run.italic && styles.italic]}>
          {run.text}
        </Text>
      ))}
    </Text>
  );
}

export default function FormattedAnswer({ text, style }: { text: string; style?: object }) {
  const blocks = parseAnswerBlocks(text);
  return (
    <View style={styles.container}>
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <Text key={index} style={[style, styles.heading, block.level <= 2 && styles.headingLarge]}>
              {cleanMathText(block.text)}
            </Text>
          );
        }
        if (block.kind === 'paragraph') {
          return <RichText key={index} text={block.text} style={style} />;
        }
        return (
          <View key={index} style={styles.list}>
            {block.items.map((item, itemIndex) => (
              <View key={itemIndex} style={styles.item}>
                <Text style={[style, styles.marker]}>
                  {block.kind === 'ordered' ? `${(block.start ?? 1) + itemIndex}.` : '•'}
                </Text>
                <View style={styles.itemText}>
                  <RichText text={item} style={style} />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  heading: { color: '#10231f', fontSize: 14, fontWeight: '800', marginTop: 6 },
  headingLarge: { fontSize: 15 },
  bold: { fontWeight: '800', color: '#10231f' },
  italic: { fontStyle: 'italic' },
  list: { gap: 6 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  marker: { minWidth: 16, fontWeight: '700' },
  itemText: { flex: 1 },
});
