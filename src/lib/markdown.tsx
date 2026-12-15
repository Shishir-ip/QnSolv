import type { ReactNode } from 'react';

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|~~[^~\n]+~~|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_)/g;

export const RICH_TEXT_HINT = '**bold**, *italic*, `code`, ~~strike~~';

/**
 * Renders the small amount of formatting teachers may use in questions.
 * Output is built from React text nodes only — nothing is ever parsed as HTML,
 * so markup in a question can never inject a script.
 */
export function renderRich(text: string): ReactNode[] {
  if (!text) return [];
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  lines.forEach((line, lineIndex) => {
    line.split(INLINE).forEach((part, partIndex) => {
      if (!part) return;
      const key = `${lineIndex}-${partIndex}`;
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) {
        out.push(<strong key={key} className="font-semibold">{renderRich(part.slice(2, -2))}</strong>);
      } else if (part.length > 4 && part.startsWith('__') && part.endsWith('__')) {
        out.push(<strong key={key} className="font-semibold">{part.slice(2, -2)}</strong>);
      } else if (part.length >= 3 && part.startsWith('`') && part.endsWith('`')) {
        out.push(
          <code key={key} className="rounded-xs bg-surface-3 px-1.5 py-0.5 font-mono text-[0.9em]">
            {part.slice(1, -1)}
          </code>,
        );
      } else if (part.length > 4 && part.startsWith('~~') && part.endsWith('~~')) {
        out.push(<del key={key}>{part.slice(2, -2)}</del>);
      } else if (part.length > 2 && part.startsWith('*') && part.endsWith('*') && !/\s\*/.test(part.slice(1, -1))) {
        out.push(<em key={key}>{part.slice(1, -1)}</em>);
      } else {
        out.push(part);
      }
    });
    if (lineIndex < lines.length - 1) out.push(<br key={`br-${lineIndex}`} />);
  });
  return out;
}

/** Plain-text version (for previews, notifications and CSV export). */
export function stripRich(text: string): string {
  return text.replace(/\*\*|__|~~|`/g, '').replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1$2');
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
