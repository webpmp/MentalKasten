import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  IconAlertTriangle,
  IconCheck,
  IconCircleCheck,
  IconLink,
  IconLinkPlus,
  IconSearch,
  IconStack2,
  IconX,
} from '@tabler/icons-react';
import { RELATIONSHIP_META } from '../lib/zettel';
import { LinkRelationship, Note } from '../types/note';
import { NoteTypeIcon } from './NoteTypeIcon';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

export type NoteLinkInsertMode = 'inline' | 'connection';

interface NoteLinkPickerSheetProps {
  isOpen: boolean;
  notes: Note[];
  currentNoteId?: string;
  existingLinkedIds?: Set<string>;
  defaultRelationship?: LinkRelationship;
  onSelectNote: (
    target: Note,
    relationship: LinkRelationship,
    mode: NoteLinkInsertMode
  ) => void;
  onClose: () => void;
}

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

export const NoteLinkPickerSheet: React.FC<NoteLinkPickerSheetProps> = ({
  isOpen,
  notes,
  currentNoteId,
  existingLinkedIds,
  defaultRelationship = 'related',
  onSelectNote,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [relationship, setRelationship] =
    useState<LinkRelationship>(defaultRelationship);
  const [insertMode, setInsertMode] = useState<NoteLinkInsertMode>('inline');

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setRelationship(defaultRelationship);
    setInsertMode('inline');

    // Auto-focus search only on desktop/fine-pointer devices so iPad Apple Pencil focus isn't hijacked
    const isFinePointerDesktop =
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    if (isFinePointerDesktop) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isOpen, defaultRelationship]);

  // Dismiss on Escape (capture phase, respecting open TouchSelect popovers)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        // If a TouchSelect dropdown menu is currently open inside the sheet, let TouchSelect close first
        if (document.querySelector('[data-touch-select-menu]')) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => n.id !== currentNoteId)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        // Active notes first, archived last
        if (a.status !== b.status) {
          return a.status === 'active' ? -1 : 1;
        }
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, currentNoteId, query]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="note-link-picker-heading"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Backdrop */}
          <motion.div
            key="note-link-picker-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/40 backdrop-blur-xs"
            aria-hidden="true"
          />

          {/* Centered Sheet / Bottom Sheet on Phone */}
          <motion.div
            key="note-link-picker-sheet"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="relative z-10 w-full sm:max-w-xl max-h-[84dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.28)] overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[var(--border)]/70 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconLinkPlus
                  className="w-5 h-5 text-[var(--text-primary)] shrink-0"
                  stroke={1.75}
                  aria-hidden="true"
                />
                <h3
                  id="note-link-picker-heading"
                  className="text-base font-semibold text-[var(--text-primary)] truncate"
                >
                  Link Note
                </h3>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close note link picker"
                className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
              >
                <IconX className="w-5 h-5" stroke={1.75} />
              </button>
            </div>

            {/* Search, Relationship Type & Insert Mode Controls */}
            <div className="px-5 py-3.5 border-b border-[var(--border)]/60 bg-[var(--surface-muted)]/35 space-y-3 shrink-0">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                {/* Search Input */}
                <div className="relative flex-1 min-w-0">
                  <IconSearch
                    className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    stroke={1.75}
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search notes by title, ID, or tag..."
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--text-primary)]/10"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      className="w-9 h-9 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] absolute right-0 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <IconX className="w-4 h-4" stroke={1.75} />
                    </button>
                  )}
                </div>

                {/* Relationship Type TouchSelect */}
                <TouchSelect
                  options={RELATIONSHIP_OPTIONS}
                  value={relationship}
                  onChange={setRelationship}
                  ariaLabel="Link relationship type"
                  align="right"
                  menuMinWidth={196}
                  className="sm:shrink-0"
                  triggerClassName="w-full sm:w-auto inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10"
                />
              </div>

              {/* Subtle Placement Toggle: Insert [[Link]] in Body vs Connection Only */}
              <div
                className="inline-flex items-center p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]/80"
                role="radiogroup"
                aria-label="Link placement"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={insertMode === 'inline'}
                  onClick={() => setInsertMode('inline')}
                  className={`px-3.5 min-h-[38px] text-xs sm:text-sm font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    insertMode === 'inline'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Insert in text + connect
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={insertMode === 'connection'}
                  onClick={() => setInsertMode('connection')}
                  className={`px-3.5 min-h-[38px] text-xs sm:text-sm font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
                    insertMode === 'connection'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Connections only
                </button>
              </div>
            </div>

            {/* Scrollable Notes List */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {filteredNotes.length === 0 ? (
                <div className="py-10 px-4 text-center text-sm text-[var(--text-muted)]">
                  No matching notes found.
                </div>
              ) : (
                <ul className="space-y-1" role="listbox" aria-label="Notes to link">
                  {filteredNotes.map((target) => {
                    const alreadyLinked = existingLinkedIds?.has(target.id);
                    return (
                      <li key={target.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={Boolean(alreadyLinked)}
                          onClick={() => {
                            onSelectNote(target, relationship, insertMode);
                            onClose();
                          }}
                          className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl text-left flex items-start gap-3 hover:bg-[var(--surface-muted)]/75 active:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                        >
                          <NoteTypeIcon type={target.type} className="w-4 h-4 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm sm:text-[15px] font-medium leading-snug text-[var(--text-primary)] line-clamp-2">
                              {target.title || 'Untitled note'}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                              <span className="font-mono tabular-nums">
                                {target.id}
                              </span>
                              {target.status === 'archived' && (
                                <span>· Archived</span>
                              )}
                            </div>
                          </div>
                          {alreadyLinked && (
                            <span
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] shrink-0 mt-1"
                              title="Already connected"
                            >
                              <IconCheck className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                              <span className="hidden sm:inline">Linked</span>
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
