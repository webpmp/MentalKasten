import React from 'react';
import {
  IconBold,
  IconCode,
  IconH3,
  IconHighlight,
  IconItalic,
  IconLink,
  IconList,
  IconListNumbers,
  IconQuote,
} from '@tabler/icons-react';

export type MarkdownFormatAction =
  | 'bold'
  | 'italic'
  | 'highlight'
  | 'code'
  | 'heading'
  | 'bullet'
  | 'numbered'
  | 'quote'
  | 'link';

export interface MarkdownTransformResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
  /** Non-null when the 'link' action inserted `[[` to open wikilink autocomplete */
  wikiTriggerPos: number | null;
  wikiQuery: string;
}

function toggleLinePrefix(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string
): { nextValue: string; selectionStart: number; selectionEnd: number } {
  const lineStart =
    selectionStart === 0 ? 0 : value.lastIndexOf('\n', selectionStart - 1) + 1;
  const rawLineEnd = value.indexOf('\n', selectionEnd);
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const allPrefixed = lines.every((line) => line.startsWith(prefix));

  let firstLineDelta = 0;
  let totalDelta = 0;

  const nextLines = lines.map((line, index) => {
    if (allPrefixed) {
      const next = line.slice(prefix.length);
      const delta = -prefix.length;
      if (index === 0) firstLineDelta = delta;
      totalDelta += delta;
      return next;
    }
    if (line.startsWith(prefix)) {
      return line;
    }
    const delta = prefix.length;
    if (index === 0) firstLineDelta = delta;
    totalDelta += delta;
    return `${prefix}${line}`;
  });

  const nextBlock = nextLines.join('\n');
  const nextValue = value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
  const nextStart = Math.max(lineStart, selectionStart + firstLineDelta);
  const nextEnd = Math.max(nextStart, selectionEnd + totalDelta);

  return {
    nextValue,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

export function applyMarkdownFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownFormatAction
): MarkdownTransformResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const selected = value.slice(start, end);

  if (action === 'bold') {
    if (selected.length === 0) {
      return {
        nextValue: `${value.slice(0, start)}****${value.slice(end)}`,
        selectionStart: start + 2,
        selectionEnd: start + 2,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    const hasOuter =
      start >= 2 &&
      value.slice(start - 2, start) === '**' &&
      value.slice(end, end + 2) === '**';

    if (hasOuter) {
      return {
        nextValue: value.slice(0, start - 2) + selected + value.slice(end + 2),
        selectionStart: start - 2,
        selectionEnd: end - 2,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    if (selected.startsWith('**') && selected.endsWith('**') && selected.length >= 4) {
      const inner = selected.slice(2, -2);
      return {
        nextValue: value.slice(0, start) + inner + value.slice(end),
        selectionStart: start,
        selectionEnd: start + inner.length,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    return {
      nextValue: `${value.slice(0, start)}**${selected}**${value.slice(end)}`,
      selectionStart: start + 2,
      selectionEnd: end + 2,
      wikiTriggerPos: null,
      wikiQuery: '',
    };
  }

  if (action === 'italic') {
    if (selected.length === 0) {
      return {
        nextValue: `${value.slice(0, start)}**${value.slice(end)}`,
        selectionStart: start + 1,
        selectionEnd: start + 1,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    const prev1 = start >= 1 ? value[start - 1] : '';
    const next1 = value[end] ?? '';
    const prev2 = start >= 2 ? value[start - 2] : '';
    const next2 = value[end + 1] ?? '';
    const prev3 = start >= 3 ? value[start - 3] : '';
    const next3 = value[end + 2] ?? '';

    // Avoid stripping one star off pure **bold**, while supporting ***bold italic***
    const isOnlyBoldOuter = prev2 === '*' && next2 === '*' && !(prev3 === '*' && next3 === '*');
    const hasOuterItalic = prev1 === '*' && next1 === '*' && !isOnlyBoldOuter;

    if (hasOuterItalic) {
      return {
        nextValue: value.slice(0, start - 1) + selected + value.slice(end + 1),
        selectionStart: start - 1,
        selectionEnd: end - 1,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    const isSelectedItalic =
      selected.startsWith('*') &&
      selected.endsWith('*') &&
      selected.length >= 2 &&
      !(selected.startsWith('**') && selected.endsWith('**') && !selected.startsWith('***'));

    if (isSelectedItalic) {
      const inner = selected.slice(1, -1);
      return {
        nextValue: value.slice(0, start) + inner + value.slice(end),
        selectionStart: start,
        selectionEnd: start + inner.length,
        wikiTriggerPos: null,
        wikiQuery: '',
      };
    }

    return {
      nextValue: `${value.slice(0, start)}*${selected}*${value.slice(end)}`,
      selectionStart: start + 1,
      selectionEnd: end + 1,
      wikiTriggerPos: null,
      wikiQuery: '',
    };
  }

  if (action === 'heading') {
    const res = toggleLinePrefix(value, start, end, '### ');
    return { ...res, wikiTriggerPos: null, wikiQuery: '' };
  }

  if (action === 'bullet') {
    const res = toggleLinePrefix(value, start, end, '- ');
    return { ...res, wikiTriggerPos: null, wikiQuery: '' };
  }

  if (action === 'quote') {
    const res = toggleLinePrefix(value, start, end, '> ');
    return { ...res, wikiTriggerPos: null, wikiQuery: '' };
  }

  if (action === 'highlight') {
    const text = selected || 'highlighted text';
    const insertion = `==${text}==`;
    return {
      nextValue: value.slice(0, start) + insertion + value.slice(end),
      selectionStart: start + 2,
      selectionEnd: start + 2 + text.length,
      wikiTriggerPos: null,
      wikiQuery: '',
    };
  }

  if (action === 'code') {
    const text = selected || 'code';
    const insertion = `\`${text}\``;
    return {
      nextValue: value.slice(0, start) + insertion + value.slice(end),
      selectionStart: start + 1,
      selectionEnd: start + 1 + text.length,
      wikiTriggerPos: null,
      wikiQuery: '',
    };
  }

  if (action === 'numbered') {
    const res = toggleLinePrefix(value, start, end, '1. ');
    return { ...res, wikiTriggerPos: null, wikiQuery: '' };
  }

  // 'link' — if cursor is already inside an open `[[...` trigger on this line, reuse it instead of nesting `[[`
  const beforeStart = value.slice(0, start);
  const lastOpen = beforeStart.lastIndexOf('[[');
  const lastClose = beforeStart.lastIndexOf(']]');
  if (selected.length === 0 && lastOpen !== -1 && lastOpen > lastClose) {
    const existingFrag = beforeStart.slice(lastOpen + 2);
    if (!existingFrag.includes('\n') && existingFrag.length <= 60) {
      return {
        nextValue: value,
        selectionStart: start,
        selectionEnd: start,
        wikiTriggerPos: lastOpen,
        wikiQuery: existingFrag,
      };
    }
  }

  // Insert `[[` (preserving any single-line selection as the search query)
  const cleanSelected = selected.includes('\n') ? '' : selected;
  const insertion = `[[${cleanSelected}`;
  const nextValue = value.slice(0, start) + insertion + value.slice(end);
  const nextCursor = start + insertion.length;

  return {
    nextValue,
    selectionStart: nextCursor,
    selectionEnd: nextCursor,
    wikiTriggerPos: start,
    wikiQuery: cleanSelected,
  };
}

interface MarkdownToolbarProps {
  onFormat: (action: MarkdownFormatAction) => void;
  className?: string;
}

const TOOLBAR_ITEMS: Array<{
  action: MarkdownFormatAction;
  label: string;
  shortHint: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
  dividerBefore?: boolean;
}> = [
  // Group 1 — Inline Formatting
  { action: 'bold', label: 'Bold', shortHint: 'Bold (**text**)', icon: IconBold },
  { action: 'italic', label: 'Italic', shortHint: 'Italic (*text*)', icon: IconItalic },
  {
    action: 'highlight',
    label: 'Highlight',
    shortHint: 'Highlight (==text==)',
    icon: IconHighlight,
  },
  {
    action: 'code',
    label: 'Inline code',
    shortHint: 'Inline code (`code`)',
    icon: IconCode,
  },
  // Group 2 — Block Formatting
  {
    action: 'heading',
    label: 'Heading',
    shortHint: 'Heading (### )',
    icon: IconH3,
    dividerBefore: true,
  },
  { action: 'bullet', label: 'Bullet List', shortHint: 'Bullet list (- )', icon: IconList },
  {
    action: 'numbered',
    label: 'Numbered List',
    shortHint: 'Numbered list (1. )',
    icon: IconListNumbers,
  },
  { action: 'quote', label: 'Blockquote', shortHint: 'Blockquote (> )', icon: IconQuote },
  // Group 3 — Note Linking
  {
    action: 'link',
    label: 'Link Note',
    shortHint: 'Insert note link ([[)',
    icon: IconLink,
    dividerBefore: true,
  },
];

export const MarkdownToolbar: React.FC<MarkdownToolbarProps> = ({
  onFormat,
  className = '',
}) => {
  return (
    <div
      role="toolbar"
      aria-label="Markdown formatting"
      className={`border-t border-[var(--border)]/70 bg-[var(--surface-muted)]/45 px-3 sm:px-5 py-1.5 ${className}`}
    >
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {TOOLBAR_ITEMS.map(({ action, shortHint, icon: Icon, dividerBefore }) => (
          <React.Fragment key={action}>
            {dividerBefore && (
              <span
                className="w-px h-6 bg-[var(--border)] mx-1 shrink-0"
                aria-hidden="true"
              />
            )}
            <button
              type="button"
              data-markdown-link-btn={action === 'link' ? 'true' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onFormat(action)}
              aria-label={shortHint}
              title={shortHint}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 rounded-xl text-sm font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]"
            >
              <Icon className="w-[18px] h-[18px] shrink-0" stroke={1.75} />
            </button>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
