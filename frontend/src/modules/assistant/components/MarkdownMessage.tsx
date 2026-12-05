import type { ReactNode } from 'react';

interface MarkdownMessageProps {
  content: string;
}

const TABLE_SEPARATOR_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/;
const HEADING_RE = /^(#{1,3})\s+(.+)$/;
const BULLET_RE = /^\s*[-*•]\s+(.+)$/;
const ORDERED_RE = /^\s*\d+\.\s+(.+)$/;

function renderFormattedSegment(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-${key++}`} className="font-semibold text-[#091e42]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-${key++}`}
          className="px-1 py-0.5 rounded bg-gray-100 text-[#0052cc] font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-${key++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/<br\s*\/?>/gi);
  if (parts.length === 1) {
    return renderFormattedSegment(text, 'seg-0');
  }
  const out: ReactNode[] = [];
  parts.forEach((part, idx) => {
    if (idx > 0) {
      out.push(<br key={`br-${idx}`} />);
    }
    if (part.length > 0) {
      out.push(...renderFormattedSegment(part, `seg-${idx}`));
    }
  });
  return out;
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').map((cell) => cell.trim());
}

function isTableLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2;
}

export function MarkdownMessage({ content }: MarkdownMessageProps) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed === '-' || trimmed === '*') {
      i++;
      continue;
    }

    // Markdown table block
    if (isTableLine(trimmed) && i + 1 < lines.length && TABLE_SEPARATOR_RE.test(lines[i + 1].trim())) {
      const headers = parseTableRow(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && isTableLine(lines[i])) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }

      blocks.push(
        <div
          key={key++}
          className="my-2 overflow-x-auto rounded-lg border border-gray-200 bg-white"
        >
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="bg-[#f4f5f7] border-b border-gray-200">
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-2.5 py-1.5 font-semibold text-[#091e42] whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="even:bg-gray-50/60">
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-2.5 py-1.5 text-gray-700 align-top whitespace-normal"
                    >
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const sizeClass = level === 1 ? 'text-sm' : 'text-xs';
      blocks.push(
        <div
          key={key++}
          className={`${sizeClass} font-bold text-[#091e42] mt-2 first:mt-0 mb-1`}
        >
          {renderInline(headingMatch[2])}
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    if (BULLET_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = BULLET_RE.exec(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push(
        <ul key={key++} className="my-1.5 pl-4 space-y-1 list-disc marker:text-[#0052cc]">
          {items.map((item, idx) => (
            <li key={idx} className="text-gray-700 leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (ORDERED_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = ORDERED_RE.exec(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push(
        <ol key={key++} className="my-1.5 pl-4 space-y-1 list-decimal marker:text-[#0052cc] marker:font-semibold">
          {items.map((item, idx) => (
            <li key={idx} className="text-gray-700 leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (group consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !isTableLine(lines[i]) &&
      !HEADING_RE.test(lines[i].trim()) &&
      !BULLET_RE.test(lines[i]) &&
      !ORDERED_RE.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push(
        <p key={key++} className="my-1 first:mt-0 last:mb-0 text-gray-800 leading-relaxed">
          {renderInline(paraLines.join(' '))}
        </p>
      );
    }
  }

  return <div className="space-y-1.5 break-words">{blocks}</div>;
}

