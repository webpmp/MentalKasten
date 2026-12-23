import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  IconAlertTriangle,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconCircleCheck,
  IconLink,
  IconPlus,
  IconStack2,
  IconX,
} from '@tabler/icons-react';
import {
  getBacklinks,
  RELATIONSHIP_META,
} from '../lib/zettel';
import { LinkRelationship, Note } from '../types/note';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

interface TagsConnectionsSheetProps {
  isOpen: boolean;
  note: Note | null;
  allNotes: Note[];
  onClose: () => void;
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onAddLink: (sourceId: string, targetId: string, relationship: LinkRelationship) => void;
  onRemoveLink: (sourceId: string, targetId: string) => void;
  onNavigateNote: (targetId: string) => void;
}

type ConnectionFilter = 'all' | 'outgoing' | 'incoming' | LinkRelationship;

interface UnifiedConnection {
  key: string;
  direction: 'outgoing' | 'incoming';
  relationship: LinkRelationship;
  noteId: string;
  targetNote: Note | undefined;
}

const RELATIONSHIP_OPTIONS: LinkRelationship[] = [
  'supports',
  'disagrees',
  'structure',
  'related',
];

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

const RELATIONSHIP_SELECT_OPTIONS: Array<TouchSelectOption<LinkRelationship>> =
  RELATIONSHIP_OPTIONS.map((rel) => {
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

export const TagsConnectionsSheet: React.FC<TagsConnectionsSheetProps> = ({
  isOpen,
  note,
  allNotes,
  onClose,
  onUpdateNote,
  onAddLink,
  onRemoveLink,
  onNavigateNote,
}) => {
  const [tagDraft, setTagDraft] = useState('');
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkRelationship, setLinkRelationship] = useState<LinkRelationship>('related');
  const [activeFilter, setActiveFilter] = useState<ConnectionFilter>('all');

  // Reset transient state when sheet closes or note changes
  useEffect(() => {
    if (!isOpen) {
      setShowLinkPicker(false);
      setLinkSearch('');
      setTagDraft('');
    }
    setActiveFilter('all');
  }, [isOpen, note?.id]);

  // Close on Escape and lock body scroll while open
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  const notesMap = useMemo(
    () => new Map(allNotes.map((n) => [n.id, n])),
    [allNotes]
  );

  const backlinks = useMemo(
    () => (note ? getBacklinks(note.id, allNotes) : []),
    [note, allNotes]
  );

  // Merge outgoing links and incoming backlinks into one unified list
  const unifiedConnections = useMemo<UnifiedConnection[]>(() => {
    if (!note) return [];
    const outgoing: UnifiedConnection[] = note.links.map((link) => ({
      key: `out-${link.targetId}-${link.relationship}`,
      direction: 'outgoing',
      relationship: link.relationship,
      noteId: link.targetId,
      targetNote: notesMap.get(link.targetId),
    }));
    const incoming: UnifiedConnection[] = backlinks.map(
      ({ sourceNote, relationship }) => ({
        key: `in-${sourceNote.id}-${relationship}`,
        direction: 'incoming',
        relationship,
        noteId: sourceNote.id,
        targetNote: sourceNote,
      })
    );
    return [...outgoing, ...incoming];
  }, [note, backlinks, notesMap]);

  const counts = useMemo(() => {
    const relCounts: Record<LinkRelationship, number> = {
      supports: 0,
      disagrees: 0,
      structure: 0,
      related: 0,
    };
    let outgoing = 0;
    let incoming = 0;
    for (const item of unifiedConnections) {
      if (item.direction === 'outgoing') outgoing += 1;
      else incoming += 1;
      relCounts[item.relationship] += 1;
    }
    return { outgoing, incoming, rel: relCounts };
  }, [unifiedConnections]);

  const filteredConnections = useMemo(() => {
    if (activeFilter === 'all') return unifiedConnections;
    if (activeFilter === 'outgoing') {
      return unifiedConnections.filter((c) => c.direction === 'outgoing');
    }
    if (activeFilter === 'incoming') {
      return unifiedConnections.filter((c) => c.direction === 'incoming');
    }
    return unifiedConnections.filter((c) => c.relationship === activeFilter);
  }, [unifiedConnections, activeFilter]);

  // Auto-reset filter if removing a link empties the currently active filter bucket
  useEffect(() => {
    if (activeFilter === 'all') return;
    if (activeFilter === 'outgoing' && counts.outgoing === 0) {
      setActiveFilter('all');
    } else if (activeFilter === 'incoming' && counts.incoming === 0) {
      setActiveFilter('all');
    } else if (
      activeFilter !== 'outgoing' &&
      activeFilter !== 'incoming' &&
      counts.rel[activeFilter] === 0
    ) {
      setActiveFilter('all');
    }
  }, [activeFilter, counts]);

  const linkableNotes = useMemo(() => {
    if (!note) return [];
    const existingTargetIds = new Set(note.links.map((l) => l.targetId));
    const q = linkSearch.trim().toLowerCase();
    return allNotes
      .filter((n) => n.id !== note.id && !existingTargetIds.has(n.id))
      .filter(
        (n) =>
          !q ||
          n.id.toLowerCase().includes(q) ||
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [allNotes, note, linkSearch]);

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note) return;
    const cleaned = tagDraft
      .trim()
      .toLowerCase()
      .replace(/^#/, '')
      .replace(/\s+/g, '-');
    if (!cleaned || note.tags.includes(cleaned)) {
      setTagDraft('');
      return;
    }
    onUpdateNote(note.id, { tags: [...note.tags, cleaned] });
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (!note) return;
    onUpdateNote(note.id, {
      tags: note.tags.filter((t) => t !== tagToRemove),
    });
  };

  const activeFilterHeader = useMemo(() => {
    if (activeFilter === 'all') return null;
    if (activeFilter === 'outgoing') {
      return {
        label: 'Outgoing links',
        Icon: IconArrowUpRight,
        color: 'var(--text-primary)',
      };
    }
    if (activeFilter === 'incoming') {
      return {
        label: 'Backlinks',
        Icon: IconArrowDownLeft,
        color: 'var(--text-primary)',
      };
    }
    return {
      label: RELATIONSHIP_META[activeFilter].label,
      Icon: RELATIONSHIP_ICON[activeFilter],
      color: RELATIONSHIP_META[activeFilter].colorVar,
    };
  }, [activeFilter]);

  if (typeof document === 'undefined') return null;

  const activeRelChips = RELATIONSHIP_OPTIONS.filter((rel) => counts.rel[rel] > 0);
  const hasDirectionChips = counts.outgoing > 0 || counts.incoming > 0;

  return createPortal(
    <AnimatePresence>
      {isOpen && note && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tags-connections-sheet-title"
          onWheel={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
        >
          {/* Dimmed Backdrop */}
          <motion.div
            key="sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Borderless Spacious Slide-Up Sheet */}
          <motion.div
            key="sheet-panel"
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="relative z-10 w-full max-w-2xl max-h-[82dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] overflow-hidden"
          >
            {/* Mobile Grab Handle */}
            <div className="sm:hidden flex justify-center pt-3 pb-1 shrink-0">
              <span
                className="w-10 h-1 rounded-full bg-[var(--border-strong)]/70"
                aria-hidden="true"
              />
            </div>

            {/* Sheet Header */}
            <div className="px-6 sm:px-7 pt-4 pb-4 border-b border-[var(--border)]/50 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2
                  id="tags-connections-sheet-title"
                  className="text-lg font-semibold text-[var(--text-primary)] truncate leading-snug"
                >
                  Connections
                </h2>
                <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5">
                  {note.title || 'Untitled note'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer whitespace-nowrap"
                >
                  Done
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close connections"
                  className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                >
                  <IconX className="w-5 h-5" stroke={1.75} />
                </button>
              </div>
            </div>

            {/* Independent Scrollable Sheet Content */}
            <div
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll px-6 sm:px-7 py-6 space-y-7 pb-[calc(1.75rem+env(safe-area-inset-bottom))]"
            >
              {/* Tags Section — Single Horizontal Scrolling Strip */}
              <section className="space-y-3" aria-label="Note tags">
                <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                  Tags
                </h3>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar p-1 -m-1">
                  <form
                    onSubmit={handleAddTag}
                    className="inline-flex items-center shrink-0 whitespace-nowrap"
                  >
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="+ Add tag"
                      className="w-32 min-h-[44px] bg-[var(--surface-muted)]/55 hover:bg-[var(--surface-muted)]/80 focus:bg-[var(--surface-muted)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] px-4 rounded-full focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--text-primary)]/20 focus:w-44 transition-all shrink-0 whitespace-nowrap"
                    />
                  </form>

                  {note.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 pl-4 pr-1.5 min-h-[44px] rounded-full bg-[var(--surface-muted)] text-[var(--text-primary)] text-sm font-medium shrink-0 whitespace-nowrap"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]/80 cursor-pointer transition-colors shrink-0"
                        aria-label={`Remove tag ${tag}`}
                      >
                        <IconX className="w-4 h-4" stroke={1.75} />
                      </button>
                    </span>
                  ))}
                </div>
              </section>

              {/* Single Unified Connections Section */}
              <section className="space-y-3" aria-label="Connections">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                    Connections
                  </h3>

                  <button
                    type="button"
                    onClick={() => setShowLinkPicker((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] hover:bg-[var(--surface-muted)]/80 rounded-full transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <IconPlus className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                    <span>Link Note</span>
                  </button>
                </div>

                {/* Borderless Tonal Link Picker */}
                {showLinkPicker && (
                  <div className="p-3.5 rounded-2xl bg-[var(--surface-muted)]/60 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <TouchSelect
                        options={RELATIONSHIP_SELECT_OPTIONS}
                        value={linkRelationship}
                        onChange={setLinkRelationship}
                        ariaLabel="Link relationship type"
                        triggerClassName="inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface)]/85 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15"
                      />
                      <input
                        type="text"
                        value={linkSearch}
                        onChange={(e) => setLinkSearch(e.target.value)}
                        placeholder="Search note by ID or title..."
                        className="flex-1 min-w-[160px] text-sm bg-[var(--surface)] rounded-xl px-4 min-h-[44px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLinkPicker(false)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] rounded-xl cursor-pointer transition-colors"
                        aria-label="Close link picker"
                      >
                        <IconX className="w-4 h-4" stroke={1.75} />
                      </button>
                    </div>

                    {linkableNotes.length === 0 ? (
                      <p className="text-sm text-[var(--text-muted)] py-1.5 px-2">
                        No unlinked notes match your query.
                      </p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto overscroll-contain divide-y divide-[var(--border)]/50 rounded-xl bg-[var(--surface)]">
                        {linkableNotes.map((target) => (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => {
                              onAddLink(note.id, target.id, linkRelationship);
                              setLinkSearch('');
                              setShowLinkPicker(false);
                            }}
                            className="w-full text-left py-3 px-4 flex items-center justify-between gap-3 hover:bg-[var(--surface-muted)]/55 transition-colors cursor-pointer min-h-[52px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[15px] font-medium text-[var(--text-primary)] truncate">
                                {target.title || 'Untitled note'}
                              </div>
                              <div className="font-mono text-[13px] text-[var(--text-muted)] tabular-nums">
                                {target.id}
                              </div>
                            </div>
                            <span className="text-sm font-medium text-[var(--text-secondary)] shrink-0">
                              + {RELATIONSHIP_META[linkRelationship].label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {unifiedConnections.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)] px-1">
                    No connections yet. Tap Link Note or type [[ in the card body.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {/* Single Unified Horizontal Icon Filter Bar */}
                    <div
                      className="flex items-center gap-2 overflow-x-auto no-scrollbar"
                      role="tablist"
                      aria-label="Filter connections"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeFilter === 'all'}
                        onClick={() => setActiveFilter('all')}
                        className={`inline-flex items-center justify-center px-4 min-h-[44px] rounded-full text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                          activeFilter === 'all'
                            ? 'theme-cta'
                            : 'bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/80'
                        }`}
                      >
                        All
                      </button>

                      {/* Direction Icon Chips */}
                      {counts.outgoing > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeFilter === 'outgoing'}
                          aria-label={`${counts.outgoing} Outgoing ${
                            counts.outgoing === 1 ? 'link' : 'links'
                          }`}
                          title={`${counts.outgoing} Outgoing ${
                            counts.outgoing === 1 ? 'link' : 'links'
                          }`}
                          onClick={() =>
                            setActiveFilter((prev) =>
                              prev === 'outgoing' ? 'all' : 'outgoing'
                            )
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-full text-sm font-medium tabular-nums transition-colors cursor-pointer shrink-0 ${
                            activeFilter === 'outgoing'
                              ? 'theme-cta'
                              : 'bg-[var(--surface-muted)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/80'
                          }`}
                        >
                          <IconArrowUpRight className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                          <span>{counts.outgoing}</span>
                        </button>
                      )}

                      {counts.incoming > 0 && (
                        <button
                          type="button"
                          role="tab"
                          aria-selected={activeFilter === 'incoming'}
                          aria-label={`${counts.incoming} ${
                            counts.incoming === 1 ? 'Backlink' : 'Backlinks'
                          }`}
                          title={`${counts.incoming} ${
                            counts.incoming === 1 ? 'Backlink' : 'Backlinks'
                          }`}
                          onClick={() =>
                            setActiveFilter((prev) =>
                              prev === 'incoming' ? 'all' : 'incoming'
                            )
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-full text-sm font-medium tabular-nums transition-colors cursor-pointer shrink-0 ${
                            activeFilter === 'incoming'
                              ? 'theme-cta'
                              : 'bg-[var(--surface-muted)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/80'
                          }`}
                        >
                          <IconArrowDownLeft className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                          <span>{counts.incoming}</span>
                        </button>
                      )}

                      {hasDirectionChips && activeRelChips.length > 0 && (
                        <span
                          className="w-px h-5 bg-[var(--border)]/80 mx-0.5 shrink-0"
                          aria-hidden="true"
                        />
                      )}

                      {/* Relationship Icon Chips (only count > 0) */}
                      {activeRelChips.map((rel) => {
                        const Icon = RELATIONSHIP_ICON[rel];
                        const relMeta = RELATIONSHIP_META[rel];
                        const count = counts.rel[rel];
                        const isActive = activeFilter === rel;
                        const label = `${count} ${relMeta.label} ${
                          count === 1 ? 'connection' : 'connections'
                        }`;
                        return (
                          <button
                            key={rel}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-label={label}
                            title={label}
                            onClick={() =>
                              setActiveFilter((prev) => (prev === rel ? 'all' : rel))
                            }
                            className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-full text-sm font-medium tabular-nums transition-colors cursor-pointer shrink-0 ${
                              isActive
                                ? 'theme-cta'
                                : 'bg-[var(--surface-muted)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/80'
                            }`}
                          >
                            <Icon
                              className="w-4 h-4 shrink-0"
                              stroke={1.75}
                              style={{
                                color: isActive ? 'currentColor' : relMeta.colorVar,
                              }}
                              aria-hidden="true"
                            />
                            <span>{count}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Subtle Active Filter Context Strip */}
                    {activeFilterHeader && (
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                          <activeFilterHeader.Icon
                            className="w-4 h-4 shrink-0"
                            stroke={1.75}
                            style={{ color: activeFilterHeader.color }}
                            aria-hidden="true"
                          />
                          <span>{activeFilterHeader.label}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveFilter('all')}
                          className="min-h-[44px] px-3 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                        >
                          Show all
                        </button>
                      </div>
                    )}

                    {/* Clean Unified Borderless List Rows */}
                    <div className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden">
                      {filteredConnections.map((item) => {
                        const relMeta = RELATIONSHIP_META[item.relationship];
                        const RelIcon = RELATIONSHIP_ICON[item.relationship];
                        const isOutgoing = item.direction === 'outgoing';
                        const titleText = item.targetNote
                          ? item.targetNote.title || 'Untitled note'
                          : 'Missing note';
                        const tooltipText = isOutgoing
                          ? `${relMeta.label}: ${titleText} (${item.noteId})`
                          : `${relMeta.inverseLabel}: ${titleText} (${item.noteId})`;

                        return (
                          <div
                            key={item.key}
                            className="flex items-center gap-2 pr-2 hover:bg-[var(--surface-muted)]/70 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (item.targetNote) {
                                  onNavigateNote(item.targetNote.id);
                                  onClose();
                                }
                              }}
                              title={tooltipText}
                              aria-label={tooltipText}
                              className="flex-1 min-w-0 min-h-[52px] px-4 py-3 text-left flex items-center gap-3 cursor-pointer"
                            >
                              <RelIcon
                                className="w-[18px] h-[18px] shrink-0"
                                stroke={1.75}
                                style={{ color: relMeta.colorVar }}
                                aria-hidden="true"
                              />
                              <span className="min-w-0 flex-1 text-[15px] font-medium text-[var(--text-primary)] leading-snug">
                                {titleText}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                isOutgoing
                                  ? onRemoveLink(note.id, item.noteId)
                                  : onRemoveLink(item.noteId, note.id)
                              }
                              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]/80 cursor-pointer shrink-0 transition-colors"
                              title={
                                isOutgoing
                                  ? `Remove link to ${titleText}`
                                  : `Remove backlink from ${titleText}`
                              }
                              aria-label={
                                isOutgoing
                                  ? `Remove link to ${titleText}`
                                  : `Remove backlink from ${titleText}`
                              }
                            >
                              <IconX className="w-4 h-4" stroke={1.75} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
