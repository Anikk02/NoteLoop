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

export default function FormattedAnswer({ text }: { text: string }) {
  const blocks = parseAnswerBlocks(text);
  return <div className="space-y-3">
    {blocks.map((block, index) => block.kind === 'ordered' ? <ol key={index} start={block.start} className="ml-5 list-outside list-decimal space-y-2">{block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1">{item}</li>)}</ol> : block.kind === 'unordered' ? <ul key={index} className="ml-5 list-outside list-disc space-y-2">{block.items.map((item, itemIndex) => <li key={itemIndex} className="pl-1">{item}</li>)}</ul> : <p key={index} className="whitespace-pre-wrap">{block.items[0]}</p>)}
  </div>;
}
