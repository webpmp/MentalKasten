import React, { useEffect, useRef, useState } from 'react';
import {
  IconBackspace,
  IconBold,
  IconChevronDown,
  IconCode,
  IconCornerDownLeft,
  IconEraser,
  IconH3,
  IconHighlight,
  IconItalic,
  IconLink,
  IconList,
  IconListNumbers,
  IconQuote,
} from '@tabler/icons-react';
import type { MarkdownFormatAction } from './MarkdownToolbar';

export type EditorToolbarAction =
  | MarkdownFormatAction
  | 'newline'
  | 'backspace'
  | 'deleteWord';

interface MarkdownEditorToolbarProps {
  onAction: (action: EditorToolbarAction) => void;
  className?: string;
}

const FORMATTING_ITEMS: Array<{
  action: MarkdownFormatAction;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
  stroke?: number;
}> = [
  { action: 'bold', label: 'Bold', title: 'Bold (**text**)', icon: IconBold, stroke: 2 },
  { action: 'italic', label: 'Italic', title: 'Italic (*text*)', icon: IconItalic },
  { action: 'highlight', label: 'Highlight', title: 'Highlight (==text==)', icon: IconHighlight },
  { action: 'code', label: 'Inline code', title: 'Inline code (`code`)', icon: IconCode },
  { action: 'heading', label: 'Heading', title: 'Heading (### )', icon: IconH3 },
  { action: 'bullet', label: 'Bullet list', title: 'Bullet list (- )', icon: IconList },
  { action: 'numbered', label: 'Numbered list', title: 'Numbered list (1. )', icon: IconListNumbers },
  { action: 'quote', label: 'Quote', title: 'Quote (> )', icon: IconQuote },
];

const HELPER_ITEMS: Array<{
  action: EditorToolbarAction;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
  isLink?: boolean;
}> = [
  { action: 'link', label: 'Link card', title: 'Insert card link ([[)', icon: IconLink, isLink: true },
  { action: 'newline', label: 'Insert new line', title: 'Insert new line', icon: IconCornerDownLeft },
  { action: 'backspace', label: 'Backspace', title: 'Backspace', icon: IconBackspace },
  { action: 'deleteWord', label: 'Delete previous word', title: 'Delete previous word', icon: IconEraser },
];

const BTN_CLASS =
  'min-w-[36px] h-9 px-2 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] transition-colors cursor-pointer shrink-0';

const MOBILE_BTN_CLASS =
  'w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] transition-colors cursor-pointer shrink-0';

export const MarkdownEditorToolbar: React.FC<MarkdownEditorToolbarProps> = ({
  onAction,
  className = '',
}) => {
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const mobileWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!formatMenuOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (mobileWrapRef.current && !mobileWrapRef.current.contains(e.target as Node)) {
        setFormatMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setFormatMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [formatMenuOpen]);

  return (
    <div className={`shrink-0 ${className}`}>
      {/* Tablet & Desktop: Full 12-button expanded toolbar */}
      <div
        role="toolbar"
        aria-label="Formatting and editing tools"
        className="hidden md:flex rounded-xl bg-[var(--surface-muted)]/75 border border-[var(--border)]/80 px-2 py-1 items-center gap-0.5 overflow-x-auto no-scrollbar"
      >
        {FORMATTING_ITEMS.map(({ action, label, title, icon: Icon, stroke = 1.75 }) => (
          <button
            key={action}
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onAction(action)}
            aria-label={label}
            title={title}
            className={BTN_CLASS}
          >
            <Icon className="w-4 h-4" stroke={stroke} aria-hidden="true" />
          </button>
        ))}

        <span
          className="w-px h-4 bg-[var(--border)] mx-1 shrink-0"
          aria-hidden="true"
        />

        {HELPER_ITEMS.map(({ action, label, title, icon: Icon, isLink }) => (
          <button
            key={action}
            type="button"
            data-markdown-link-btn={isLink ? 'true' : undefined}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onAction(action)}
            aria-label={label}
            title={title}
            className={BTN_CLASS}
          >
            <Icon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>
        ))}
      </div>

      {/* Phone (< md): Single non-scrolling row with Aa ▾ format popover */}
      <div
        ref={mobileWrapRef}
        role="toolbar"
        aria-label="Formatting and editing tools"
        className="relative flex md:hidden items-center justify-between gap-1 px-2 py-1 rounded-xl bg-[var(--surface-muted)]/75 border border-[var(--border)]/80"
      >
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setFormatMenuOpen((prev) => !prev)}
          aria-label="Formatting options"
          aria-expanded={formatMenuOpen}
          aria-haspopup="menu"
          className={`px-2.5 h-9 rounded-xl inline-flex items-center gap-1 text-sm font-medium transition-colors cursor-pointer shrink-0 ${
            formatMenuOpen
              ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-2xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]'
          }`}
        >
          <span className="font-serif text-[15px] leading-none">Aa</span>
          <IconChevronDown className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
        </button>

        {formatMenuOpen && (
          <div
            role="menu"
            aria-label="Text formatting"
            className="absolute left-0 top-full mt-1.5 z-[60] bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-xl p-1.5 grid grid-cols-4 gap-1"
          >
            {FORMATTING_ITEMS.map(({ action, label, title, icon: Icon, stroke = 1.75 }) => (
              <button
                key={action}
                type="button"
                role="menuitem"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onAction(action);
                  setFormatMenuOpen(false);
                }}
                aria-label={label}
                title={title}
                className={MOBILE_BTN_CLASS}
              >
                <Icon className="w-4 h-4" stroke={stroke} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}

        <span
          className="w-px h-4 bg-[var(--border)] mx-0.5 shrink-0"
          aria-hidden="true"
        />

        {HELPER_ITEMS.map(({ action, label, title, icon: Icon, isLink }) => (
          <button
            key={action}
            type="button"
            data-markdown-link-btn={isLink ? 'true' : undefined}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              setFormatMenuOpen(false);
              onAction(action);
            }}
            aria-label={label}
            title={title}
            className={MOBILE_BTN_CLASS}
          >
            <Icon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
};
