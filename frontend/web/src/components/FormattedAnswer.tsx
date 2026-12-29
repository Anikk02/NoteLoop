type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'ordered' | 'unordered'; items: string[]; start?: number };

type InlineRun = { text: string; bold?: boolean; italic?: boolean; code?: boolean };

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

function cleanMathText(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) => formatMathSegment(math))
    .replace(/\$([^$\n]+?)\$/g, (_, math: string) => formatMathSegment(math));
}

function parseInlineRuns(text: string): InlineRun[] {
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
    else if (token.startsWith('`') && token.endsWith('`')) runs.push({ text: token.slice(1, -1), code: true });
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

function RichText({ text }: { text: string }) {
  return (
    <>
      {parseInlineRuns(text).map((run, index) => {
        if (run.bold) return <strong key={index} className="font-semibold text-ink-900">{run.text}</strong>;
        if (run.italic) return <em key={index}>{run.text}</em>;
        if (run.code) return <code key={index} className="rounded bg-ink-100 px-1 py-0.5 font-mono text-[0.92em]">{run.text}</code>;
        return <span key={index}>{run.text}</span>;
      })}
    </>
  );
}

export default function FormattedAnswer({ text }: { text: string }) {
  const blocks = parseAnswerBlocks(text);
  return (
    <div className="space-y-3">
      {blocks.map((block, index) => {
        if (block.kind === 'heading') {
          return (
            <h4 key={index} className={`pt-1 font-bold text-ink-900 ${block.level <= 2 ? 'text-base' : 'text-sm'}`}>
              {cleanMathText(block.text)}
            </h4>
          );
        }
        if (block.kind === 'ordered') {
          return (
            <ol key={index} start={block.start} className="ml-5 list-outside list-decimal space-y-1.5">
              {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1"><RichText text={item} /></li>)}
            </ol>
          );
        }
        if (block.kind === 'unordered') {
          return (
            <ul key={index} className="ml-5 list-outside list-disc space-y-1.5">
              {block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1"><RichText text={item} /></li>)}
            </ul>
          );
        }
        return <p key={index} className="whitespace-pre-wrap"><RichText text={block.text} /></p>;
      })}
    </div>
  );
}
