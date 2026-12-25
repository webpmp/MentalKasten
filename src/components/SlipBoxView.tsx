import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  IconArchive,
  IconGripVertical,
  IconPlus,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { getBacklinks, NOTE_TYPE_META, sortNotesForDeck } from '../lib/zettel';
import { LinkRelationship, Note, NoteType, PrintOptions, SlipBoxFilter } from '../types/note';
import { NoteCardEditor } from './NoteCardEditor';
import { NoteTypeIcon } from './NoteTypeIcon';
import { TouchSelect } from './TouchSelect';

type SlipBoxSort = 'custom' | 'folgezettel' | 'updated' | 'title';

const DIM_FILTER_THRESHOLD = 20;

function formatCompactCount(count: number): string {
  if (count < 1000) return String(count);
  const compact = (count / 1000).toFixed(count % 1000 >= 100 ? 1 : 0);
  return `${compact.replace(/\.0$/, '')}k`;
}

const SLIPBOX_SORT_STORAGE_KEY = 'mentalkasten_slipbox_sort_v1';

const SORT_OPTIONS: Array<{ value: SlipBoxSort; label: string }> = [
  { value: 'custom', label: 'Custom Order' },
  { value: 'folgezettel', label: 'ID (Folgezettel)' },
  { value: 'updated', label: 'Recently Updated' },
  { value: 'title', label: 'Title (A–Z)' },
];

function loadSavedSlipBoxSort(): SlipBoxSort {
  if (typeof window === 'undefined') return 'custom';
  try {
    const raw = window.localStorage.getItem(SLIPBOX_SORT_STORAGE_KEY);
    if (
      raw === 'custom' ||
      raw === 'folgezettel' ||
      raw === 'updated' ||
      raw === 'title'
    ) {
      return raw;
    }
  } catch {
    // Ignore storage read errors in restricted sandboxes
  }
  return 'custom';
}

function compareFolgezettelIds(aId: string, bId: string): number {
  const tokenPattern = /(\d+|[a-zA-Z]+|[^a-zA-Z\d]+)/g;
  const aTokens = aId.match(tokenPattern) ?? [aId];
  const bTokens = bId.match(tokenPattern) ?? [bId];
  const len = Math.min(aTokens.length, bTokens.length);

  for (let i = 0; i < len; i += 1) {
    const aSeg = aTokens[i];
    const bSeg = bTokens[i];
    if (aSeg === bSeg) continue;

    const aIsNum = /^\d+$/.test(aSeg);
    const bIsNum = /^\d+$/.test(bSeg);
    if (aIsNum && bIsNum) {
      const diff = Number(aSeg) - Number(bSeg);
      if (diff !== 0) return diff;
    } else if (aIsNum !== bIsNum) {
      return aIsNum ? -1 : 1;
    } else {
      const cmp = aSeg.localeCompare(bSeg, undefined, { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }
  }

  return aTokens.length - bTokens.length;
}

function getPlainTextExcerpt(content: string): string {
  if (!content) return '';
  return content
    .replace(/\r\n/g, '\n')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/(\*\*|__|\*|_|`|~~)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface SlipBoxViewProps {
  notes: Note[];
  noteOrder: string[];
  selectedNoteId: string | null;
  filter: SlipBoxFilter;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: SlipBoxFilter) => void;
  onSelectNote: (id: string) => void;
  onReorderNotes: (orderedIds: string[]) => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onAddLink: (sourceId: string, targetId: string, relationship: LinkRelationship) => void;
  onRemoveLink: (sourceId: string, targetId: string) => void;
  onDeleteNote: (id: string) => void;
  onOpenDistill: (note: Note) => void;
  onOpenCapture: (defaultType?: NoteType) => void;
  onPrintSingleCard: (noteId: string) => void;
  onOpenHelp: () => void;
  showPrintGuides?: boolean;
  onTogglePrintGuides?: () => void;
  printOptions?: Pick<PrintOptions, 'showTags' | 'showLinks' | 'showSource' | 'showAttachment'>;
  onEditingChange?: (editing: boolean) => void;
}

interface SortableSlipRowProps {
  card: Note;
  idx: number;
  isLast: boolean;
  isSelected: boolean;
  isHighlighted?: boolean;
  isFirstMatch?: boolean;
  isDimmed?: boolean;
  matchRank?: number;
  totalConnections: number;
  canDrag: boolean;
  onOpenCard: (id: string) => void;
}

const SortableSlipRow: React.FC<SortableSlipRowProps> = ({
  card,
  idx,
  isLast,
  isSelected,
  isHighlighted = false,
  isFirstMatch = false,
  isDimmed = false,
  matchRank = 0,
  totalConnections,
  canDrag,
  onOpenCard,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id, disabled: !canDrag });

  const typeMeta = NOTE_TYPE_META[card.type];
  const excerpt = useMemo(() => getPlainTextExcerpt(card.content), [card.content]);
  const yawDeg = idx % 2 === 0 ? '-0.35deg' : '0.35deg';

  // Strictly maintain natural back-to-front card-catalog stacking order (only an actively dragged card lifts above all others)
  const rowStyle: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 60 : idx + 1,
  };

  const cardStyle = {
    '--slip-yaw': yawDeg,
  } as React.CSSProperties;

  return (
    <div
      ref={setNodeRef}
      style={rowStyle}
      data-dragging={isDragging ? 'true' : undefined}
      data-first-match={isFirstMatch ? 'true' : undefined}
      className={`slip-catalog-row relative ${idx > 0 ? '-mt-5' : ''} ${
        isDragging ? 'opacity-95' : ''
      }`}
    >
      <div
        style={{
          ...cardStyle,
          transitionDelay: isHighlighted
            ? `${Math.min(matchRank * 25, 150)}ms`
            : '0ms',
        }}
        className={`slip-catalog-card transition-all duration-200 ease-out transform-gpu w-full bg-[var(--surface)] border border-b-0 flex items-stretch ${
          isDragging
            ? 'min-h-[135px] rounded-t-xl rounded-b-none [mask-image:linear-gradient(to_bottom,black_60%,transparent_100%)]'
            : isLast
            ? 'rounded-t-xl rounded-b-none shadow-none pb-3'
            : 'rounded-t-xl rounded-b-none pb-3.5'
        } ${
          isDragging
            ? 'border-[var(--border-strong)] shadow-[0_18px_36px_-10px_rgba(0,0,0,0.2)]'
            : isHighlighted
            ? `${!isLast ? '-translate-y-1.5 hover:-translate-y-1.5' : 'translate-y-0 hover:translate-y-0'} bg-[var(--surface)] border-[var(--text-primary)]/45 shadow-[0_-4px_12px_-2px_rgba(0,0,0,0.08)]`
            : isDimmed
            ? 'bg-[var(--surface)] border-[var(--border)]'
            : isSelected
            ? 'border-[var(--border-strong)] ring-2 ring-[var(--text-primary)]/10 shadow-[0_-4px_14px_-4px_rgba(0,0,0,0.1)]'
            : isLast
            ? 'border-[var(--border)]'
            : idx > 0
            ? 'border-[var(--border)] shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.08)]'
            : 'border-[var(--border)] shadow-[0_-2px_10px_rgba(0,0,0,0.03)]'
        }`}
      >
        <button
          type="button"
          {...(canDrag ? attributes : {})}
          {...(canDrag ? listeners : {})}
          disabled={!canDrag}
          aria-label={
            canDrag
              ? `Reorder note ${card.id}`
              : 'Reordering available in Custom Order'
          }
          title={
            canDrag
              ? 'Hold or drag to reorder'
              : 'Switch to Custom Order to reorder'
          }
          className={`min-w-[44px] flex items-center justify-center shrink-0 transition-opacity duration-150 focus:outline-none ${
            isDimmed ? 'opacity-45' : ''
          } ${
            canDrag
              ? 'text-[var(--text-muted)]/65 hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing touch-none'
              : 'text-[var(--text-muted)]/25 cursor-not-allowed'
          }`}
        >
          <IconGripVertical className="w-4 h-4" stroke={1.75} />
        </button>

        <button
          type="button"
          onClick={() => onOpenCard(card.id)}
          aria-label={`Open ${typeMeta.shortLabel} note ${card.id}: ${card.title || 'Untitled note'}`}
          className={`flex-1 min-w-0 text-left py-2 md:py-2.5 pr-4 sm:pr-5 pl-1 cursor-pointer min-h-[52px] md:min-h-[56px] transition-opacity duration-150 ${
            isDimmed ? 'opacity-45' : ''
          } ${
            isLast ? 'pb-3 md:pb-4' : 'pb-5 md:pb-7'
          }`}
        >
          {/* Line 1 (Primary): Readable 2-Line Title Hero */}
          <h3 className="text-sm md:text-[15.5px] sm:text-base font-medium text-[var(--text-primary)] leading-snug line-clamp-2">
            {card.title || 'Untitled note'}
          </h3>

          {/* Line 2 (Secondary Metadata): Semantic note-type icon + Note ID on left, link count on right */}
          <div className="flex items-center justify-between gap-3 mt-1.5">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <NoteTypeIcon type={card.type} className="w-3.5 h-3.5" />
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] truncate">
                {card.id}
              </span>
            </span>

            {totalConnections > 0 && (
              <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                {totalConnections} {totalConnections === 1 ? 'link' : 'links'}
              </span>
            )}
          </div>

          {/* Collapsible 2-Line Content Peek (expands smoothly on pointer hover) */}
          {excerpt && (
            <div className="slip-catalog-peek">
              <div className="overflow-hidden">
                <p className="pt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                  {excerpt}
                </p>
              </div>
            </div>
          )}
        </button>
      </div>
    </div>
  );
};

export const SlipBoxView: React.FC<SlipBoxViewProps> = ({
  notes,
  noteOrder,
  selectedNoteId,
  filter,
  searchQuery,
  onSearchChange,
  onFilterChange,
  onSelectNote,
  onReorderNotes,
  onUpdateNote,
  onAddLink,
  onRemoveLink,
  onDeleteNote,
  onOpenDistill,
  onOpenCapture,
  onPrintSingleCard,
  onOpenHelp,
  showPrintGuides = false,
  onTogglePrintGuides,
  printOptions,
  onEditingChange,
}) => {
  const [editorSheetOpen, setEditorSheetOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SlipBoxSort>(() => loadSavedSlipBoxSort());

  useEffect(() => {
    try {
      window.localStorage.setItem(SLIPBOX_SORT_STORAGE_KEY, sortBy);
    } catch {
      // Ignore storage write errors in restricted sandboxes
    }
  }, [sortBy]);

  // Configure @dnd-kit sensors with TouchSensor delay so vertical scroll never triggers accidental drag
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const counts = useMemo(() => {
    const active = notes.filter((n) => n.status === 'active');
    return {
      all: active.length,
      fleeting: active.filter((n) => n.type === 'fleeting').length,
      literature: active.filter((n) => n.type === 'literature').length,
      permanent: active.filter((n) => n.type === 'permanent').length,
      archived: notes.filter((n) => n.status === 'archived').length,
    };
  }, [notes]);

  const drawerCards = useMemo(() => {
    const subset =
      filter === 'archived'
        ? notes.filter((n) => n.status === 'archived')
        : notes.filter((n) => n.status === 'active');

    if (sortBy === 'folgezettel') {
      return [...subset].sort((a, b) => compareFolgezettelIds(a.id, b.id));
    }
    if (sortBy === 'updated') {
      return [...subset].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    if (sortBy === 'title') {
      return [...subset].sort((a, b) =>
        (a.title || a.id).localeCompare(b.title || b.id, undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
    }
    return sortNotesForDeck(subset, noteOrder);
  }, [notes, noteOrder, filter, sortBy]);

  const hasActiveFilter =
    filter !== 'archived' && (Boolean(searchQuery.trim()) || filter !== 'all');

  const matchedIdSet = useMemo(() => {
    const set = new Set<string>();
    const q = searchQuery.trim().toLowerCase();
    for (const n of drawerCards) {
      const typeOk =
        filter === 'archived' || filter === 'all' || n.type === filter;
      const queryOk =
        !q ||
        String(n.id ?? '').toLowerCase().includes(q) ||
        String(n.title ?? '').toLowerCase().includes(q) ||
        String(n.content ?? '').toLowerCase().includes(q) ||
        (n.tags ?? []).some((t) => String(t).toLowerCase().includes(q));
      if (typeOk && queryOk) set.add(n.id);
    }
    return set;
  }, [drawerCards, filter, searchQuery]);

  const matchCount = matchedIdSet.size;
  const shouldHideNonMatches =
    filter !== 'archived' && counts.all >= DIM_FILTER_THRESHOLD && hasActiveFilter;
  const visibleDrawerCards = useMemo(
    () =>
      shouldHideNonMatches
        ? drawerCards.filter((n) => matchedIdSet.has(n.id))
        : drawerCards,
    [shouldHideNonMatches, drawerCards, matchedIdSet]
  );
  const stackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hasActiveFilter || matchCount === 0) return;
    const stack = stackRef.current;
    const target = stack?.querySelector<HTMLElement>('[data-first-match="true"]');
    if (stack && target) {
      const top = Math.max(0, target.offsetTop - 16);
      stack.scrollTo({ top, behavior: 'smooth' });
    }
  }, [searchQuery, filter, hasActiveFilter, matchCount]);

  const activeNote = useMemo(() => {
    if (!selectedNoteId) return null;
    return notes.find((n) => n.id === selectedNoteId) ?? null;
  }, [notes, selectedNoteId]);

  // Close sheet if the active note is removed
  useEffect(() => {
    if (editorSheetOpen && !activeNote) {
      setEditorSheetOpen(false);
    }
  }, [editorSheetOpen, activeNote]);

  // Bubble-phase Escape dismissal & body scroll lock so nested popovers (like [[ link picker) handle Escape first
  useEffect(() => {
    if (!editorSheetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        setEditorSheetOpen(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [editorSheetOpen]);

  const handleOpenCard = (id: string) => {
    onSelectNote(id);
    setEditorSheetOpen(true);
  };

  const handleNavigateNote = (targetId: string) => {
    const target = notes.find((n) => n.id === targetId);
    if (!target) return;
    if (target.status === 'archived') {
      onFilterChange('archived');
    } else if (filter !== 'all' && filter !== target.type) {
      onFilterChange('all');
    }
    onSearchChange('');
    onSelectNote(targetId);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const visibleIds = visibleDrawerCards.map((c) => c.id);
    const oldVisibleIdx = visibleIds.indexOf(String(active.id));
    const newVisibleIdx = visibleIds.indexOf(String(over.id));
    if (oldVisibleIdx === -1 || newVisibleIdx === -1) return;

    const reorderedVisible = arrayMove(visibleIds, oldVisibleIdx, newVisibleIdx);

    // Splice the reordered subset back into the full persisted noteOrder
    const visibleSet = new Set(visibleIds);
    const fullOrder = [...noteOrder];
    notes.forEach((n) => {
      if (!fullOrder.includes(n.id)) fullOrder.push(n.id);
    });

    let cursor = 0;
    const nextOrder = fullOrder.map((id) => {
      if (visibleSet.has(id)) {
        const replacement = reorderedVisible[cursor];
        cursor += 1;
        return replacement;
      }
      return id;
    });

    onReorderNotes(nextOrder);
  };

  const canDrag = sortBy === 'custom' && searchQuery.trim().length === 0;
  const activeSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? 'Custom Order';

  const dividerTabs: Array<{ id: SlipBoxFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'fleeting', label: 'Inbox', count: counts.fleeting },
    { id: 'literature', label: 'Literature', count: counts.literature },
    { id: 'permanent', label: 'Permanent', count: counts.permanent },
  ];

  const editorSheetPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {editorSheetOpen && activeNote && (
              <div
                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 no-print"
                role="dialog"
                aria-modal="true"
                aria-label={`Editing note ${activeNote.title || activeNote.id}`}
              >
                {/* Dimmed Backdrop */}
                <motion.div
                  key="slip-editor-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  onClick={() => setEditorSheetOpen(false)}
                  className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
                  aria-hidden="true"
                />

                {/* Focused Borderless Editor Overlay Sheet */}
                <motion.div
                  key="slip-editor-panel"
                  initial={{ opacity: 0, y: 40, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 32, scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  className="relative z-10 w-full max-w-3xl h-[93dvh] sm:h-auto sm:max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--canvas)] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] overflow-hidden"
                >
                  {/* Mobile Grab Handle */}
                  <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0">
                    <span
                      className="w-10 h-1 rounded-full bg-[var(--border-strong)]/70"
                      aria-hidden="true"
                    />
                  </div>

                  {/* Sheet Top Bar */}
                  <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--border)]/60 flex items-center justify-end gap-1.5 shrink-0 bg-[var(--surface)]/80 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => setEditorSheetOpen(false)}
                      className="px-5 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorSheetOpen(false)}
                      aria-label="Close note editor"
                      className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                    >
                      <IconX className="w-5 h-5" stroke={1.75} />
                    </button>
                  </div>

                  {/* Independent Scrollable Note Editor Body */}
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll p-3 sm:p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                    <NoteCardEditor
                      note={activeNote}
                      allNotes={notes}
                      onUpdateNote={onUpdateNote}
                      onAddLink={onAddLink}
                      onRemoveLink={onRemoveLink}
                      onDeleteNote={(id) => {
                        onDeleteNote(id);
                        setEditorSheetOpen(false);
                      }}
                      onNavigateNote={handleNavigateNote}
                      onOpenDistill={(n) => {
                        setEditorSheetOpen(false);
                        onOpenDistill(n);
                      }}
                      onPrintSingleCard={(id) => {
                        setEditorSheetOpen(false);
                        onPrintSingleCard(id);
                      }}
                      onOpenHelp={onOpenHelp}
                      showPrintGuides={showPrintGuides}
                      onTogglePrintGuides={onTogglePrintGuides}
                      printOptions={printOptions}
                      onTagClick={(tag) => onSearchChange(tag)}
                      onBodyModeChange={(mode) => onEditingChange?.(mode === 'edit')}
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <section
      className="flex-1 min-h-0 flex flex-col w-full max-w-3xl mx-auto px-3 sm:px-6 pt-3 md:pt-6 pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-8 overflow-x-clip"
      aria-label="Slip Box Drawer View"
    >
      <div className="flex-1 min-h-0 flex flex-col gap-3 md:gap-3.5">
        {/* Filter Tabs */}
        <div
          className="flex items-center gap-1 p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] overflow-x-auto no-scrollbar whitespace-nowrap shrink-0"
          role="tablist"
          aria-label="Slip box drawer filters"
        >
          {dividerTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-2.5 md:px-4 min-h-[38px] md:min-h-[44px] text-xs md:text-sm font-medium rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1 md:gap-1.5 ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.id !== 'all' && tab.id !== 'archived' && (
                  <NoteTypeIcon type={tab.id} className="w-3.5 h-3.5 md:w-4 md:h-4" />
                )}
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] md:text-xs tabular-nums ${
                    active ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {formatCompactCount(tab.count)}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'archived'}
            onClick={() => onFilterChange('archived')}
            title="Archived notes"
            className={`ml-auto px-2.5 md:px-3.5 min-h-[38px] md:min-h-[44px] min-w-[38px] md:min-w-[44px] text-xs md:text-sm font-medium rounded-full transition-all cursor-pointer inline-flex items-center justify-center gap-1 md:gap-1.5 whitespace-nowrap shrink-0 ${
              filter === 'archived'
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <IconArchive className="w-3.5 h-3.5 md:w-4 md:h-4" stroke={1.75} aria-hidden="true" />
            <span className="font-mono text-[11px] md:text-xs tabular-nums">{formatCompactCount(counts.archived)}</span>
          </button>
        </div>

        {/* Full-Width Centered Archival Drawer Container */}
        <div className="flex-1 min-h-0 flex flex-col rounded-2xl bg-[var(--surface-muted)]/80 border border-[var(--border)] p-3 md:p-5 pb-0 md:pb-0 shadow-[inset_0_2px_10px_rgba(0,0,0,0.03)] overflow-hidden">
          {/* Search, Sort & Add Slip Row */}
          <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-2.5 mb-3 md:mb-4 shrink-0">
            <div className="relative flex items-center w-full md:flex-1 md:min-w-[180px]">
              <IconSearch
                className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                stroke={1.75}
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                enterKeyHint="search"
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape' && searchQuery) {
                    e.preventDefault();
                    onSearchChange('');
                  }
                }}
                placeholder="Filter drawer..."
                className={`w-full pl-10 ${
                  searchQuery.trim().length > 0 ? 'pr-28' : 'pr-10'
                } min-h-[40px] md:min-h-[44px] text-base md:text-sm bg-[var(--surface)] border border-[var(--border)] rounded-xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]`}
              />
              {searchQuery.trim().length > 0 && (
                <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] whitespace-nowrap select-none">
                    {matchCount} {matchCount === 1 ? 'match' : 'matches'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label="Clear filter"
                    title="Clear filter (Esc)"
                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    <IconX className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 md:gap-2.5 shrink-0 w-full md:w-auto">
              <TouchSelect
                options={SORT_OPTIONS}
                value={sortBy}
                onChange={setSortBy}
                ariaLabel="Sort slip box notes"
                align="right"
                className="flex-1 min-w-0 md:flex-initial"
                triggerClassName="inline-flex items-center justify-between gap-2.5 w-full md:w-auto min-h-[40px] md:min-h-[44px] pl-3.5 md:pl-4 pr-3 rounded-xl text-base md:text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
              />

              <button
                type="button"
                onClick={() =>
                  onOpenCapture(
                    filter === 'fleeting' || filter === 'literature' || filter === 'permanent'
                      ? filter
                      : 'fleeting'
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 md:px-4 min-h-[40px] md:min-h-[44px] text-xs md:text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <IconPlus className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
          </div>

          {/* Sortable Stacked Tactile Cards */}
          <div className="flex-1 min-h-0 flex flex-col pt-1 pb-2 overflow-hidden">
            {visibleDrawerCards.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No slips in this tray
                </p>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  {filter === 'archived'
                    ? 'Archived notes appear here when moved out of your active slip box.'
                    : 'Capture a new slip or switch tabs to browse other notes.'}
                </p>
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={visibleDrawerCards.map((c) => c.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div
                    ref={stackRef}
                    className="slip-catalog-stack flex-1 min-h-0 flex flex-col overflow-y-auto pt-3.5 pb-0 paper-scroll"
                  >
                    {(() => {
                      let nextMatchRank = 0;
                      return visibleDrawerCards.map((card, idx) => {
                        const isSelected = editorSheetOpen && activeNote?.id === card.id;
                        const incomingCount = getBacklinks(card.id, notes).length;
                        const totalConnections = card.links.length + incomingCount;
                        const isMatch = hasActiveFilter && matchedIdSet.has(card.id);
                        const matchRank = isMatch ? nextMatchRank++ : 0;

                        return (
                          <SortableSlipRow
                            key={card.id}
                            card={card}
                            idx={idx}
                            isLast={idx === visibleDrawerCards.length - 1}
                            isSelected={isSelected}
                            isHighlighted={isMatch}
                            isFirstMatch={isMatch && matchRank === 0}
                            isDimmed={hasActiveFilter && !matchedIdSet.has(card.id)}
                            matchRank={matchRank}
                            totalConnections={totalConnections}
                            canDrag={canDrag}
                            onOpenCard={handleOpenCard}
                          />
                        );
                      });
                    })()}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>

          {/* Quiet Drawer Footer / Edge-to-Edge Archival Fleuron */}
          <div
            aria-hidden="true"
            className="mt-0 -mx-3.5 sm:-mx-5 px-4 sm:px-6 py-3 border-t border-[var(--border-strong)] flex items-center gap-3 text-[var(--text-muted)] opacity-55"
          >
            {/* Left diamond finial + flexible hairline rule */}
            <div className="flex-1 flex items-center">
              <svg
                viewBox="0 0 8 8"
                fill="currentColor"
                className="w-[6px] h-[6px] shrink-0"
              >
                <path d="M4 0L8 4L4 8L0 4Z" />
              </svg>
              <div className="flex-1 h-px bg-current opacity-65 ml-1.5" />
            </div>

            {/* Centered fleur-de-lis + S-scrolls (fixed natural aspect ratio) */}
            <svg
              viewBox="0 0 96 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-[96px] h-[18px] shrink-0"
            >
              {/* Left S-scrolls */}
              <path d="M4 10C12 10 17 6 24 6C28 6 30 7.8 28 9.5" strokeOpacity="0.85" />
              <path d="M4 10C12 10 17 14 24 14C28 14 30 12.2 28 10.5" strokeOpacity="0.85" />

              {/* Centered fleur-de-lis */}
              <g transform="translate(39, 1) scale(0.75)">
                <path d="M12 2.5C10.2 5.2 9.5 7.6 9.5 10.2C9.5 12.1 10.4 13.7 12 14.5C13.6 13.7 14.5 12.1 14.5 10.2C14.5 7.6 13.8 5.2 12 2.5Z" />
                <path d="M10.2 14.5C8.1 14.2 5.5 12.5 4.8 9.8C4.3 7.8 5.7 6.3 7.3 6.8C8.8 7.3 9.2 9.3 8.2 10.6" />
                <path d="M13.8 14.5C15.9 14.2 18.5 12.5 19.2 9.8C19.7 7.8 18.3 6.3 16.7 6.8C15.2 7.3 14.8 9.3 15.8 10.6" />
                <path d="M7.5 14.5H16.5" />
                <path d="M12 14.5V21" />
                <path d="M9.6 18.2C10.4 19.4 11.2 20.3 12 21C12.8 20.3 13.6 19.4 14.4 18.2" />
              </g>

              {/* Right S-scrolls */}
              <path d="M92 10C84 10 79 6 72 6C68 6 66 7.8 68 9.5" strokeOpacity="0.85" />
              <path d="M92 10C84 10 79 14 72 14C68 14 66 12.2 68 10.5" strokeOpacity="0.85" />
            </svg>

            {/* Right flexible hairline rule + diamond finial */}
            <div className="flex-1 flex items-center">
              <div className="flex-1 h-px bg-current opacity-65 mr-1.5" />
              <svg
                viewBox="0 0 8 8"
                fill="currentColor"
                className="w-[6px] h-[6px] shrink-0"
              >
                <path d="M4 0L8 4L4 8L0 4Z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {editorSheetPortal}
    </section>
  );
};
