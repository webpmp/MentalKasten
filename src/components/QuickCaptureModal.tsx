import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconBook,
  IconBrush,
  IconCircleCheck,
  IconLink,
  IconLinkPlus,
  IconSettings,
  IconStack2,
  IconX,
} from '@tabler/icons-react';
import {
  generateNoteId,
  NOTE_TYPE_META,
  RELATIONSHIP_META,
  sortNotesForDeck,
} from '../lib/zettel';
import {
  CardIdSettings,
  LinkRelationship,
  Note,
  NoteLink,
  NoteSketch,
  NoteType,
} from '../types/note';
import { NoteLinkInsertMode, NoteLinkPickerSheet } from './NoteLinkPickerSheet';
import { NoteTypeIcon } from './NoteTypeIcon';
import { SketchCanvas, SketchCanvasHandle } from './SketchCanvas';
import { SketchGallery } from './SketchGallery';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

interface QuickCaptureModalProps {
  isOpen: boolean;
  defaultType: NoteType;
  existingNotes: Note[];
  noteOrder: string[];
  idSettings: CardIdSettings;
  onClose: () => void;
  onCreateNote: (note: Note) => void;
  onOpenSettings: () => void;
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

const RELATIONSHIP_SELECT_OPTIONS: Array<TouchSelectOption<LinkRelationship>> = (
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

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  isOpen,
  defaultType,
  existingNotes,
  noteOrder,
  idSettings,
  onClose,
  onCreateNote,
  onOpenSettings,
}) => {
  const [noteType, setNoteType] = useState<NoteType>(defaultType);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [source, setSource] = useState('');
  const [sketches, setSketches] = useState<NoteSketch[]>([]);
  const [tagsRaw, setTagsRaw] = useState('');
  const [initialTargetId, setInitialTargetId] = useState('');
  const [initialRelationship, setInitialRelationship] =
    useState<LinkRelationship>('related');
  const [attachedLinks, setAttachedLinks] = useState<NoteLink[]>([]);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [isSketching, setIsSketching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const sketchCanvasRef = useRef<SketchCanvasHandle | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNoteType(defaultType);
    setTitle('');
    setContent('');
    setSource('');
    setSketches([]);
    setTagsRaw('');
    setInitialTargetId('');
    setInitialRelationship('related');
    setAttachedLinks([]);
    setLinkPickerOpen(false);
    setIsSketching(false);
    setErrorMsg(null);
    lastSelectionRef.current = null;
    requestAnimationFrame(() => titleInputRef.current?.focus());
  }, [isOpen, defaultType]);

  const handleTypeSelect = (nextType: NoteType) => {
    setNoteType(nextType);
  };

  const previewId = useMemo(
    () => generateNoteId(noteType, existingNotes, undefined, idSettings),
    [noteType, existingNotes, idSettings]
  );

  const sortedTargets = useMemo(
    () =>
      sortNotesForDeck(
        existingNotes.filter((n) => n.status === 'active'),
        noteOrder
      ),
    [existingNotes, noteOrder]
  );

  const targetNoteOptions = useMemo<Array<TouchSelectOption<string>>>(
    () => [
      { value: '', label: 'None' },
      ...sortedTargets.map((n) => ({
        value: n.id,
        label: n.title || 'Untitled note',
        icon: <NoteTypeIcon type={n.type} className="w-4 h-4" />,
      })),
    ],
    [sortedTargets]
  );

  // Lock background scroll & dismiss on Escape (bubble phase so open TouchSelect menus close first)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const notesMap = useMemo(
    () => new Map(existingNotes.map((n) => [n.id, n])),
    [existingNotes]
  );

  const linkedIdSet = useMemo(() => {
    const set = new Set<string>(attachedLinks.map((l) => l.targetId));
    if (initialTargetId) set.add(initialTargetId);
    return set;
  }, [attachedLinks, initialTargetId]);

  if (!isOpen) return null;

  const meta = NOTE_TYPE_META[noteType];

  const recordBodySelection = () => {
    const el = bodyTextareaRef.current;
    if (!el) return;
    lastSelectionRef.current = {
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  };

  const handleInsertSketch = (sketch: NoteSketch) => {
    setSketches((prev) => [...prev, sketch]);
    setIsSketching(false);
  };

  const handleSelectLinkedNote = (
    target: Note,
    relationship: LinkRelationship,
    mode: NoteLinkInsertMode
  ) => {
    setAttachedLinks((prev) => {
      const filtered = prev.filter((l) => l.targetId !== target.id);
      return [...filtered, { targetId: target.id, relationship }];
    });

    if (mode === 'inline') {
      const displayTitle = (target.title || target.id)
        .replace(/[\[\]|]/g, '')
        .trim();
      const sel = lastSelectionRef.current;
      const start = Math.max(0, Math.min(sel?.start ?? content.length, content.length));
      const end = Math.max(start, Math.min(sel?.end ?? start, content.length));
      const before = content.slice(0, start);
      const after = content.slice(end);
      const needsLeadingSpace = before.length > 0 && !/[\s(\[{]$/.test(before);
      const needsTrailingSpace =
        after.length === 0 || !/^[\s.,;:!?)}\]]/.test(after);
      const token = `${needsLeadingSpace ? ' ' : ''}[[${displayTitle}]]${
        needsTrailingSpace ? ' ' : ''
      }`;
      const nextContent = `${before}${token}${after}`;
      const nextPos = before.length + token.length;

      setContent(nextContent);
      lastSelectionRef.current = { start: nextPos, end: nextPos };

      requestAnimationFrame(() => {
        if (bodyTextareaRef.current) {
          bodyTextareaRef.current.focus();
          bodyTextareaRef.current.setSelectionRange(nextPos, nextPos);
        }
      });
    } else {
      requestAnimationFrame(() => {
        bodyTextareaRef.current?.focus();
      });
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Give this note a concise title before saving.');
      titleInputRef.current?.focus();
      return;
    }

    const generatedId = generateNoteId(
      noteType,
      existingNotes,
      undefined,
      idSettings
    );

    // If saving while sketching with active strokes, auto-export and attach the drawing
    let finalSketches = sketches;
    if (isSketching && sketchCanvasRef.current?.hasStrokes()) {
      const activeSketch = sketchCanvasRef.current.exportSketch();
      if (activeSketch) {
        finalSketches = [...sketches, activeSketch];
      }
    }

    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-'))
      .filter(Boolean);

    const combinedLinks: NoteLink[] = [...attachedLinks];
    if (
      initialTargetId &&
      !combinedLinks.some((l) => l.targetId === initialTargetId)
    ) {
      combinedLinks.push({
        targetId: initialTargetId,
        relationship: initialRelationship,
      });
    }

    const now = Date.now();
    const newNote: Note = {
      id: generatedId,
      type: noteType,
      title: trimmedTitle,
      content: content.trim(),
      source: source.trim() ? source.trim() : undefined,
      sketches: finalSketches.length > 0 ? finalSketches : undefined,
      tags: Array.from(new Set(tags)),
      links: combinedLinks,
      createdAt: now,
      updatedAt: now,
      status: 'active',
    };

    onCreateNote(newNote);
    onClose();
  };

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const typeSegmentedControl = (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]/70"
      role="radiogroup"
      aria-label="Note type"
    >
      {(['fleeting', 'literature', 'permanent'] as NoteType[]).map((t) => {
        const active = noteType === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => handleTypeSelect(t)}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] sm:min-h-[44px] text-sm font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <NoteTypeIcon type={t} className="w-4 h-4" />
            <span>{NOTE_TYPE_META[t].label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleFormKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-capture-heading"
      className="no-print fixed inset-0 z-50 flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]"
    >
      {/* Sticky Full-Width Top Bar */}
      <header className="px-4 sm:px-8 py-3 border-b border-[var(--border)]/70 bg-[var(--surface)]/90 backdrop-blur-md shrink-0">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Clean Cancel Action (no cramped title beside action) */}
          <div className="flex items-center shrink-0">
            <h2 id="quick-capture-heading" className="sr-only">
              Quick Capture
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center px-3.5 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          </div>

          {/* Center (Wide Tablet / Desktop): Note Type Segmented Pill */}
          <div className="hidden lg:flex items-center justify-center shrink-0">
            {typeSegmentedControl}
          </div>

          {/* Right: Sketch Toggle + Primary Save Card CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSketching((v) => !v)}
              aria-pressed={isSketching}
              aria-label="Draw a sketch or diagram"
              className={`inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] min-w-[44px] text-sm font-medium rounded-full border transition-colors cursor-pointer whitespace-nowrap ${
                isSketching
                  ? 'theme-cta border-transparent'
                  : 'bg-[var(--surface)] text-[var(--text-primary)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
              }`}
              title="Draw a sketch or diagram"
            >
              <IconBrush className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Sketch</span>
            </button>

            <button
              type="submit"
              className="px-5 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer whitespace-nowrap"
            >
              Save Card
            </button>
          </div>
        </div>

        {/* Compact Centered Note Type Segmented Pill Row for Phone & Portrait iPad */}
        <div className="lg:hidden mt-2.5 flex justify-center overflow-x-auto no-scrollbar">
          {typeSegmentedControl}
        </div>
      </header>

      {/* Generous Full-Height Centered Writing Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll flex flex-col">
        <div className="w-full max-w-4xl mx-auto px-5 sm:px-10 py-6 sm:py-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex-1 flex flex-col gap-5">
          {/* Subtle Note Type Hint */}
          <div className={`text-sm font-medium ${meta.accentTextClass}`}>
            {meta.description}
          </div>

          {/* Editorial Title Input */}
          <div>
            <label htmlFor="capture-title" className="sr-only">
              Note Title
            </label>
            <input
              ref={titleInputRef}
              id="capture-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={
                noteType === 'fleeting'
                  ? 'Capture the core thought or question...'
                  : noteType === 'literature'
                  ? 'Author — Core claim or excerpt title...'
                  : 'State one atomic idea as a clear title...'
              }
              className="w-full bg-transparent font-serif text-2xl sm:text-[30px] font-medium tracking-tight leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/65 focus:outline-none pb-3 border-b border-[var(--border)]/70"
            />
          </div>

          {/* Literature Source Citation Line */}
          {noteType === 'literature' && (
            <div className="flex items-center gap-2.5 pb-2.5 border-b border-[var(--border)]/50 shrink-0">
              <IconBook
                className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                stroke={1.75}
                aria-hidden="true"
              />
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Add source citation (book, author, URL, page or timestamp)..."
                className="w-full bg-transparent text-sm sm:text-base italic text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none min-h-[40px]"
              />
            </div>
          )}

          {/* Touch-Friendly Link Note Action Row (ideal for Apple Pencil Scribble) */}
          {!isSketching && (
            <div className="shrink-0 flex flex-wrap items-center gap-2 -mt-1">
              <button
                type="button"
                onClick={() => {
                  recordBodySelection();
                  setLinkPickerOpen(true);
                }}
                aria-haspopup="dialog"
                className="min-h-[44px] px-3.5 rounded-full bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-muted)] text-sm font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
              >
                <IconLinkPlus className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span>Link Note</span>
              </button>

              {attachedLinks.map((link) => {
                const target = notesMap.get(link.targetId);
                const relMeta = RELATIONSHIP_META[link.relationship];
                const RelIcon = RELATIONSHIP_ICON[link.relationship];
                return (
                  <span
                    key={link.targetId}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1 min-h-[38px] rounded-full bg-[var(--surface-muted)]/70 border border-[var(--border)] text-xs font-medium text-[var(--text-secondary)] max-w-[240px]"
                  >
                    <RelIcon
                      className="w-3.5 h-3.5 shrink-0"
                      stroke={1.75}
                      style={{ color: relMeta.colorVar }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[var(--text-primary)]">
                      {target?.title || link.targetId}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedLinks((prev) =>
                          prev.filter((l) => l.targetId !== link.targetId)
                        )
                      }
                      aria-label={`Remove link to ${target?.title || link.targetId}`}
                      className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] transition-colors cursor-pointer shrink-0"
                    >
                      <IconX className="w-3.5 h-3.5" stroke={1.75} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* Expanding Writing Body or Sketch Canvas */}
          {isSketching ? (
            <div className="flex-1 min-h-[280px] flex flex-col">
              <SketchCanvas
                ref={sketchCanvasRef}
                onInsertSketch={handleInsertSketch}
                onCancel={() => setIsSketching(false)}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-[260px]">
              <label htmlFor="capture-body" className="sr-only">
                Note Content
              </label>
              <textarea
                ref={bodyTextareaRef}
                id="capture-body"
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  lastSelectionRef.current = {
                    start: e.target.selectionStart,
                    end: e.target.selectionEnd,
                  };
                }}
                onSelect={recordBodySelection}
                onKeyUp={recordBodySelection}
                onClick={recordBodySelection}
                onBlur={recordBodySelection}
                placeholder="Write in Markdown (Apple Pencil Scribble converts to text; attach freehand sketches on the card)... Type [[ to link a note."
                className="w-full flex-1 min-h-[260px] bg-transparent resize-none text-base sm:text-[17px] leading-relaxed text-[var(--text-primary)]/90 placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>
          )}

          {/* Attached Transparent Sketches (cleanly above bottom metadata row) */}
          {!isSketching && sketches.length > 0 && (
            <SketchGallery
              sketches={sketches}
              noteTitle={title.trim() || undefined}
              editable
              onRemoveSketch={(sketchId) =>
                setSketches((prev) => prev.filter((s) => s.id !== sketchId))
              }
            />
          )}

          {errorMsg && (
            <p className="text-sm font-medium shrink-0" style={{ color: 'var(--danger-fg)' }}>
              {errorMsg}
            </p>
          )}

          {/* Quiet Bottom Metadata Section (Tags, Optional Link, Optional Card ID) */}
          <div className="shrink-0 pt-5 border-t border-[var(--border)]/70 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 text-sm">
              {/* Tags */}
              <div className="md:col-span-5">
                <label
                  htmlFor="capture-tags"
                  className="block text-[var(--text-secondary)] font-medium mb-1.5"
                >
                  Tags
                </label>
                <input
                  id="capture-tags"
                  type="text"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="inbox, cognition, reading"
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3.5 min-h-[44px] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                />
              </div>

              {/* Link to Note (Optional) — Custom TouchSelect Dropdowns */}
              <div className="md:col-span-7">
                <label
                  htmlFor="capture-link-target"
                  className="flex items-center gap-1.5 text-[var(--text-secondary)] font-medium mb-1.5"
                >
                  <IconLink className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                  <span>Link to note (optional)</span>
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <TouchSelect
                    id="capture-link-relationship"
                    options={RELATIONSHIP_SELECT_OPTIONS}
                    value={initialRelationship}
                    onChange={setInitialRelationship}
                    ariaLabel="Relationship type"
                    menuMinWidth={190}
                    className="sm:shrink-0"
                    triggerClassName="w-full sm:w-auto inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                  />
                  <TouchSelect
                    id="capture-link-target"
                    options={targetNoteOptions}
                    value={initialTargetId}
                    onChange={setInitialTargetId}
                    ariaLabel="Link to note"
                    align="right"
                    menuMinWidth={280}
                    className="flex-1 min-w-0"
                    triggerClassName="w-full inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>
            </div>

            {/* Quiet Read-Only Auto ID Preview Pill & Keyboard Shortcut Hint */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full bg-[var(--surface-muted)]/75 border border-[var(--border)]/80 text-xs text-[var(--text-secondary)]">
                  <span>Auto ID:</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                    {previewId}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-full text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconSettings className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Change format</span>
                </button>
              </div>

              <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
                Press ⌘/Ctrl + Enter to save · Esc to cancel
              </span>
            </div>
          </div>
        </div>
      </div>
      <NoteLinkPickerSheet
        isOpen={linkPickerOpen}
        notes={sortedTargets}
        existingLinkedIds={linkedIdSet}
        defaultRelationship={initialRelationship}
        onSelectNote={handleSelectLinkedNote}
        onClose={() => setLinkPickerOpen(false)}
      />
    </form>
  );
};
