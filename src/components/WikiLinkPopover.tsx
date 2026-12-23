import React, { useEffect, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconCircleCheck,
  IconLink,
  IconSearch,
  IconStack2,
  IconTag,
  IconX,
} from '@tabler/icons-react';
import { RELATIONSHIP_META } from '../lib/zettel';
import { LinkRelationship, Note } from '../types/note';
import { NoteTypeIcon } from './NoteTypeIcon';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

const RELATIONSHIP_ICON: Record<
  LinkRelationship,
  React.ComponentType<{
    className?: string;
    style?: React.CSSProperties;
    stroke?: number;
  }>
> = {
  supports: IconCircleCheck,
  disagrees: IconAlertTriangle,
  structure: IconStack2,
  related: IconLink,
};

const RELATIONSHIP_OPTIONS: Array<TouchSelectOption<LinkRelationship>> = (
  ['related', 'supports', 'disagrees', 'structure'] as LinkRelationship[]
).map((rel) => {
  const Icon = RELATIONSHIP_ICON[rel];
  return {
    value: rel,
    label: RELATIONSHIP_META[rel].label,
    icon: (
      <Icon
        className="w-4 h-4 shrink-0"
        stroke={1.75}
        style={{ color: RELATIONSHIP_META[rel].colorVar }}
        aria-hidden="true"
      />
    ),
  };
});

export interface WikiLinkPopoverProps {
  mode: 'typed' | 'toolbar';
  query: string;
  alias: string;
  candidates: Note[];
  highlightIdx: number;
  relationship?: LinkRelationship;
  onQueryChange?: (q: string) => void;
  onAliasChange: (a: string) => void;
  onRelationshipChange?: (rel: LinkRelationship) => void;
  onSelectNote: (note: Note) => void;
  onHighlightChange: (idx: number) => void;
  onDismiss: () => void;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  idPrefix: string;
}

export const WikiLinkPopover: React.FC<WikiLinkPopoverProps> = ({
  mode,
  query,
  alias,
  candidates,
  highlightIdx,
  relationship,
  onQueryChange,
  onAliasChange,
  onRelationshipChange,
  onSelectNote,
  onHighlightChange,
  onDismiss,
  popoverRef,
  idPrefix,
}) => {
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const aliasInputRef = useRef<HTMLInputElement | null>(null);

  const selectedNoteId = selectedNote?.id ?? null;

  // When opened via toolbar button, gently focus search input
  useEffect(() => {
    if (mode === 'toolbar') {
      const raf = requestAnimationFrame(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [mode]);

  const handleRowSelect = (cand: Note, idx: number) => {
    setSelectedNote(cand);
    onHighlightChange(idx);
    // Focus display alias field so user can optionally customize anchor text
    requestAnimationFrame(() => {
      const input = aliasInputRef.current;
      if (input) {
        input.focus({ preventScroll: true });
        const len = input.value.length;
        input.setSelectionRange(len, len);
      }
    });
  };

  const handleConfirmInsert = () => {
    if (!selectedNote) return;
    onSelectNote(selectedNote);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
      return;
    }
    if (e.key === 'ArrowDown' && candidates.length > 0) {
      e.preventDefault();
      const nextIdx = (highlightIdx + 1) % candidates.length;
      onHighlightChange(nextIdx);
      setSelectedNote(candidates[nextIdx]);
      return;
    }
    if (e.key === 'ArrowUp' && candidates.length > 0) {
      e.preventDefault();
      const nextIdx = (highlightIdx - 1 + candidates.length) % candidates.length;
      onHighlightChange(nextIdx);
      setSelectedNote(candidates[nextIdx]);
      return;
    }
    if (e.key === 'Enter') {
      const target =
        selectedNote ??
        (candidates.length > 0
          ? candidates[highlightIdx] ?? candidates[0]
          : null);
      if (target) {
        e.preventDefault();
        onSelectNote(target);
      }
    }
  };

  const previewInsertion = (() => {
    if (!selectedNote) return null;
    const displayTitle = (selectedNote.title || selectedNote.id)
      .replace(/[\[\]|]/g, '')
      .trim();
    const cleanAlias = alias.replace(/[\[\]|]/g, '').trim();
    return cleanAlias && cleanAlias !== displayTitle
      ? `[[${displayTitle}|${cleanAlias}]]`
      : `[[${displayTitle}]]`;
  })();

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Insert note link"
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      className="absolute left-3 right-3 sm:left-6 sm:right-auto bottom-2 z-30 sm:w-full max-w-md max-h-[calc(100%-12px)] flex flex-col bg-[var(--surface)] border border-[var(--border-strong)] rounded-2xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.22)] overflow-hidden"
    >
      {/* Header Row: Title + Optional Relationship Picker + Close Button */}
      <div className="shrink-0 flex items-center justify-between gap-2 pl-4 pr-1.5 py-1.5 border-b border-[var(--border)] bg-[var(--surface-muted)]/60">
        <span className="text-sm font-medium text-[var(--text-secondary)] truncate">
          {mode === 'typed' && query ? `Link note · "${query}"` : 'Link note'}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {relationship && onRelationshipChange && (
            <TouchSelect
              id={`wiki-rel-${idPrefix}`}
              options={RELATIONSHIP_OPTIONS}
              value={relationship}
              onChange={onRelationshipChange}
              ariaLabel="Link relationship type"
              align="right"
              preventFocusSteal
              triggerClassName="inline-flex items-center justify-between gap-2 min-h-[40px] pl-3 pr-2.5 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--text-primary)]/15"
            />
          )}

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onDismiss}
            aria-label="Dismiss link picker"
            title="Dismiss (Esc)"
            className="min-h-[44px] min-w-[44px] w-11 h-11 rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] transition-colors cursor-pointer shrink-0"
          >
            <IconX className="w-4 h-4" stroke={1.75} />
          </button>
        </div>
      </div>

      {/* Filter & Optional Alias Controls */}
      <div className="shrink-0 px-3 py-2 bg-[var(--surface-muted)]/30 border-b border-[var(--border)]/60 space-y-1.5">
        {mode === 'toolbar' && onQueryChange && (
          <div className="relative flex items-center">
            <IconSearch
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none"
              stroke={1.75}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                onQueryChange(e.target.value);
                onHighlightChange(0);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Search notes to link..."
              aria-label="Search notes to link"
              className="w-full min-h-[40px] pl-9 pr-3 text-sm bg-[var(--surface)] rounded-xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--text-primary)]/15"
            />
          </div>
        )}

        <div className="relative flex items-center">
          <IconTag
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 pointer-events-none"
            stroke={1.75}
            aria-hidden="true"
          />
          <input
            ref={aliasInputRef}
            type="text"
            value={alias}
            onChange={(e) => onAliasChange(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Display alias (optional, e.g. short phrase)"
            aria-label="Optional display alias"
            className="w-full min-h-[40px] pl-9 pr-8 text-sm bg-[var(--surface)] rounded-xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--text-primary)]/15"
          />
          {alias && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAliasChange('')}
              aria-label="Clear display alias"
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] absolute right-1 cursor-pointer"
            >
              <IconX className="w-3.5 h-3.5" stroke={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Candidate Notes List (click selects without closing) */}
      {candidates.length === 0 ? (
        <div className="px-4 py-3 text-sm text-[var(--text-muted)]">
          No matching notes found.
        </div>
      ) : (
        <ul
          className="flex-1 min-h-0 max-h-44 overflow-y-auto overscroll-contain paper-scroll divide-y divide-[var(--border)]/50"
          role="listbox"
          aria-label="Notes available to link"
        >
          {candidates.map((cand, idx) => {
            const titleText = cand.title || cand.id;
            const isSelected = selectedNoteId === cand.id;
            const isHighlighted = !selectedNoteId && idx === highlightIdx;

            return (
              <li key={cand.id} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleRowSelect(cand, idx)}
                  className={`w-full text-left px-4 py-2.5 flex items-center gap-2.5 text-sm transition-colors cursor-pointer min-h-[44px] ${
                    isSelected
                      ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                      : isHighlighted
                      ? 'bg-[var(--surface-muted)]/55 text-[var(--text-primary)]'
                      : 'hover:bg-[var(--surface-muted)]/45 text-[var(--text-primary)]'
                  }`}
                >
                  <NoteTypeIcon type={cand.type} className="w-4 h-4" />
                  <span
                    className={`truncate flex-1 ${
                      isSelected ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {titleText}
                  </span>
                  {isSelected && (
                    <IconCheck
                      className="w-4 h-4 text-[var(--text-primary)] shrink-0"
                      stroke={1.75}
                      aria-hidden="true"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Sticky Footer Bar: Live Preview + Insert Link CTA */}
      <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-muted)]/50 px-3.5 py-2 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {previewInsertion ? (
            <div
              className="font-mono text-xs text-[var(--text-primary)] truncate"
              title={previewInsertion}
            >
              {previewInsertion}
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)] truncate">
              Select a note to link
            </div>
          )}
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleConfirmInsert}
          disabled={!selectedNote}
          className="min-h-[44px] px-5 rounded-full text-sm font-medium theme-cta transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
        >
          Insert Link
        </button>
      </div>
    </div>
  );
};
