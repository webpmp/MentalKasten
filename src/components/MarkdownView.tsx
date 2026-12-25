import React from 'react';
import { Note, NoteSketch } from '../types/note';

interface MarkdownViewProps {
  content: string;
  notesMap?: Map<string, Note>;
  sketches?: NoteSketch[];
  onNavigateNote?: (noteId: string) => void;
  className?: string;
}

/**
 * Safe, zero-HTML-injection Markdown renderer tailored for Zettelkasten slips and essays.
 * Uses semantic theme custom properties for AA contrast across all themes.
 */
export const MarkdownView: React.FC<MarkdownViewProps> = ({
  content,
  notesMap,
  sketches,
  onNavigateNote,
  className = '',
}) => {
  const titleMap = React.useMemo(() => {
    const map = new Map<string, Note>();
    if (notesMap) {
      for (const n of notesMap.values()) {
        const key = n.title.trim().toLowerCase();
        if (key && !map.has(key)) {
          map.set(key, n);
        }
      }
    }
    return map;
  }, [notesMap]);

  const sketchMap = React.useMemo(() => {
    const map = new Map<string, NoteSketch>();
    if (sketches) {
      for (const s of sketches) {
        map.set(s.id, s);
      }
    }
    return map;
  }, [sketches]);

  if (!content.trim()) {
    if (sketches && sketches.length > 0) {
      return null;
    }
    return (
      <p className="text-sm italic text-[var(--text-muted)]">
        Empty card. Tap to start writing.
      </p>
    );
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    const tokens: React.ReactNode[] = [];
    const pattern =
      /\[\[([^\]]+)\]\]|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|==([^=]+)==/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let partIdx = 0;

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        tokens.push(text.slice(lastIndex, match.index));
      }

      const key = `${keyPrefix}-${partIdx++}`;

      if (match[1] !== undefined) {
        const rawInner = match[1].trim();
        let linkedNote: Note | undefined;
        let displayLabel = rawInner;

        const pipeIdx = rawInner.indexOf('|');
        if (pipeIdx >= 0) {
          const left = rawInner.slice(0, pipeIdx).trim();
          const right = rawInner.slice(pipeIdx + 1).trim();
          linkedNote =
            notesMap?.get(left) ??
            titleMap.get(left.toLowerCase()) ??
            titleMap.get(right.toLowerCase());
          displayLabel = right || linkedNote?.title || left;
        } else {
          // Try direct ID match, then human-readable title match, then legacy "ID: Label" syntax
          linkedNote = notesMap?.get(rawInner) ?? titleMap.get(rawInner.toLowerCase());
          if (linkedNote) {
            displayLabel = linkedNote.title || linkedNote.id;
          } else {
            const colonIdx = rawInner.indexOf(':');
            if (colonIdx >= 0) {
              const maybeId = rawInner.slice(0, colonIdx).trim();
              const maybeLabel = rawInner.slice(colonIdx + 1).trim();
              const byColonId = notesMap?.get(maybeId);
              if (byColonId) {
                linkedNote = byColonId;
                displayLabel = maybeLabel || byColonId.title || byColonId.id;
              }
            }
          }
        }

        tokens.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (linkedNote && onNavigateNote) {
                onNavigateNote(linkedNote.id);
              }
            }}
            title={
              linkedNote
                ? `Open "${linkedNote.title || linkedNote.id}"`
                : `Note "${displayLabel}" not found`
            }
            className={`inline font-sans text-[14px] font-medium px-1.5 py-0.5 mx-0.5 rounded-md box-decoration-clone transition-colors ${
              linkedNote
                ? 'bg-[var(--surface-muted)] text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-2 hover:bg-[var(--border)]/70 cursor-pointer'
                : 'bg-[var(--surface-muted)]/60 text-[var(--text-muted)] cursor-default'
            }`}
          >
            {displayLabel}
          </button>
        );
      } else if (match[2] !== undefined) {
        tokens.push(
          <strong key={key} className="font-semibold text-[var(--text-primary)]">
            {match[2]}
          </strong>
        );
      } else if (match[3] !== undefined) {
        tokens.push(
          <em key={key} className="italic text-[var(--text-primary)]">
            {match[3]}
          </em>
        );
      } else if (match[4] !== undefined) {
        tokens.push(
          <code
            key={key}
            className="font-mono text-[12.5px] bg-[var(--surface-muted)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]"
          >
            {match[4]}
          </code>
        );
      } else if (match[5] !== undefined && match[6] !== undefined) {
        tokens.push(
          <a
            key={key}
            href={match[6]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="underline underline-offset-2 text-[var(--rel-structure)] hover:opacity-80"
          >
            {match[5]}
          </a>
        );
      } else if (match[7] !== undefined) {
        tokens.push(
          <mark
            key={key}
            className="px-1 py-0.5 rounded bg-amber-200/60 text-[var(--text-primary)] print:bg-transparent print:rounded-none print:px-0 print:border-b-[1.5px] print:border-[#888]"
          >
            {match[7]}
          </mark>
        );
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
      tokens.push(text.slice(lastIndex));
    }

    return tokens;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2
            key={`b-${i}`}
            className="font-serif text-xl font-semibold tracking-tight text-[var(--text-primary)] mt-5 mb-2.5 first:mt-0"
          >
            {renderInline(text, `h1-${i}`)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={`b-${i}`}
            className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)] mt-4 mb-2 first:mt-0"
          >
            {renderInline(text, `h2-${i}`)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={`b-${i}`}
            className="text-[14px] font-semibold text-[var(--text-primary)] mt-3.5 mb-1.5 first:mt-0"
          >
            {renderInline(text, `h3-${i}`)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`b-${i}`}
          className="border-l-[1.5px] border-[#9ca3af]/80 pl-3 py-0.5 my-2.5 italic text-[var(--text-secondary)] bg-transparent rounded-none leading-relaxed"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx} className={qIdx > 0 ? 'mt-1' : ''}>
              {renderInline(ql, `q-${i}-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={`b-${i}`}
          className="my-2.5 pl-5 list-disc space-y-1.5 text-[14.5px] leading-relaxed text-[var(--text-primary)] marker:text-[var(--text-muted)]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`b-${i}`}
          className="my-2.5 pl-5 list-decimal space-y-1 text-[14.5px] leading-relaxed text-[var(--text-primary)] marker:text-[var(--text-secondary)] marker:font-normal"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const sketchImgMatch = trimmed.match(/^!\[([^\]]*)\]\(sketch:([a-zA-Z0-9_-]+)\)$/);
    if (sketchImgMatch) {
      const altText = sketchImgMatch[1].trim() || 'Sketch';
      const sketchObj = sketchMap.get(sketchImgMatch[2]);
      if (sketchObj) {
        blocks.push(
          <figure
            key={`b-${i}`}
            className="my-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3 flex justify-center"
          >
            <img
              src={sketchObj.dataUrl}
              alt={altText}
              className="max-h-56 max-w-full object-contain"
            />
          </figure>
        );
      }
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^!\[([^\]]*)\]\(sketch:([a-zA-Z0-9_-]+)\)$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p
        key={`b-${i}`}
        className="my-2.5 first:mt-0 last:mb-0 text-[14.5px] leading-relaxed text-[var(--text-primary)]"
      >
        {renderInline(paraLines.join(' '), `p-${i}`)}
      </p>
    );
  }

  return <div className={className}>{blocks}</div>;
};
