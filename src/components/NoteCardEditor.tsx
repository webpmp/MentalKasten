import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconAlertTriangle,
  IconArchive,
  IconArrowDownLeft,
  IconArrowUpRight,
  IconBook,
  IconBrush,
  IconChevronRight,
  IconCircleCheck,
  IconDots,
  IconEye,
  IconFrame,
  IconHelp,
  IconLink,
  IconLinkPlus,
  IconPencil,
  IconPlus,
  IconPrinter,
  IconRestore,
  IconSparkles,
  IconStack2,
  IconTag,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  formatShortDate,
  getBacklinks,
  NOTE_TYPE_META,
  RELATIONSHIP_META,
} from '../lib/zettel';
import { LinkRelationship, Note, NoteSketch, NoteType, PrintOptions } from '../types/note';
import { MarkdownView } from './MarkdownView';
import { paginateMarkdownContent } from './PrintSheetRenderer';
import {
  applyMarkdownFormat,
  MarkdownFormatAction,
  MarkdownToolbar,
} from './MarkdownToolbar';
import {
  EditorToolbarAction,
  MarkdownEditorToolbar,
} from './MarkdownEditorToolbar';
import { NoteLinkInsertMode, NoteLinkPickerSheet } from './NoteLinkPickerSheet';
import { NoteTypeIcon } from './NoteTypeIcon';
import { SketchCanvas, SketchCanvasHandle } from './SketchCanvas';
import { SketchGallery } from './SketchGallery';
import { WikiLinkPopover } from './WikiLinkPopover';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

interface NoteCardEditorProps {
  note: Note;
  allNotes: Note[];
  onUpdateNote: (id: string, patch: Partial<Note>) => void;
  onAddLink: (sourceId: string, targetId: string, relationship: LinkRelationship) => void;
  onRemoveLink: (sourceId: string, targetId: string) => void;
  onDeleteNote: (id: string) => void;
  onNavigateNote: (targetId: string) => void;
  onOpenDistill: (note: Note) => void;
  onPrintSingleCard?: (noteId: string) => void;
  onOpenHelp?: () => void;
  compact?: boolean;
  /** Lock card height so 3D Rolodex wheel geometry never stretches or artifacts */
  lockedHeight?: boolean;
  /** When provided, tapping the Tags & Connections footer opens an external sheet instead of expanding inline */
  onOpenMetadataSheet?: () => void;
  showPrintGuides?: boolean;
  onTogglePrintGuides?: () => void;
  printOptions?: Pick<PrintOptions, 'showTags' | 'showLinks' | 'showSource' | 'showAttachment'>;
  onTagClick?: (tag: string) => void;
  onBodyModeChange?: (mode: CardBodyMode) => void;
}

interface WikiPickerState {
  mode: 'typed' | 'toolbar';
  start: number;
  end: number;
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

const NOTE_TYPE_SELECT_OPTIONS: Array<TouchSelectOption<NoteType>> = (
  ['fleeting', 'literature', 'permanent'] as NoteType[]
).map((t) => ({
  value: t,
  label: NOTE_TYPE_META[t].label,
  icon: <NoteTypeIcon type={t} className="w-4 h-4" />,
}));

type CardBodyMode = 'edit' | 'preview' | 'sketch';

export const NoteCardEditor: React.FC<NoteCardEditorProps> = ({
  note,
  allNotes,
  onUpdateNote,
  onAddLink,
  onRemoveLink,
  onDeleteNote,
  onNavigateNote,
  onOpenDistill,
  onPrintSingleCard,
  onOpenHelp,
  compact = false,
  lockedHeight = false,
  onOpenMetadataSheet,
  showPrintGuides = false,
  onTogglePrintGuides,
  printOptions,
  onTagClick,
  onBodyModeChange,
}) => {
  const [bodyMode, setBodyMode] = useState<CardBodyMode>('preview');
  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkRelationship, setLinkRelationship] = useState<LinkRelationship>('related');
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [wikiPicker, setWikiPicker] = useState<WikiPickerState | null>(null);
  const [wikiQuery, setWikiQuery] = useState('');
  const [wikiAlias, setWikiAlias] = useState('');
  const [wikiRel, setWikiRel] = useState<LinkRelationship>('related');
  const [wikiHighlightIdx, setWikiHighlightIdx] = useState(0);
  const [linkSheetOpen, setLinkSheetOpen] = useState(false);
  const [tagsModalOpen, setTagsModalOpen] = useState(false);
  const [connectionsModalOpen, setConnectionsModalOpen] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const lastSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const wikiPopoverRef = useRef<HTMLDivElement | null>(null);
  const preSketchModeRef = useRef<'preview' | 'edit'>('preview');
  const sketchCanvasRef = useRef<SketchCanvasHandle | null>(null);

  const commitSketchAndSwitch = (targetMode: 'preview' | 'edit') => {
    if (bodyMode === 'sketch' && sketchCanvasRef.current?.hasStrokes()) {
      const exported = sketchCanvasRef.current.exportSketch();
      if (exported) {
        onUpdateNote(note.id, {
          sketches: [...(note.sketches ?? []), exported],
        });
      }
    }
    setBodyMode(targetMode);
  };
  const previewTapRef = useRef<{
    x: number;
    y: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);

  const enterEditMode = (focusTarget: 'title' | 'body' = 'body') => {
    setBodyMode('edit');
    requestAnimationFrame(() => {
      if (focusTarget === 'title') {
        titleInputRef.current?.focus();
      } else {
        textareaRef.current?.focus();
      }
    });
  };

  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (bodyMode !== 'preview') return;
    previewTapRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollTop: previewScrollRef.current?.scrollTop ?? 0,
      moved: false,
    };
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const tap = previewTapRef.current;
    if (!tap || tap.moved) return;
    const dx = e.clientX - tap.x;
    const dy = e.clientY - tap.y;
    if (Math.hypot(dx, dy) > 8) {
      tap.moved = true;
    }
  };

  const handlePreviewTapToEdit = (
    e: React.MouseEvent<HTMLElement>,
    focusTarget: 'title' | 'body' = 'body'
  ) => {
    if (bodyMode !== 'preview') return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, textarea, select, [role="button"], [data-sketch-gallery="true"]'
      )
    ) {
      previewTapRef.current = null;
      return;
    }

    const selection = window.getSelection?.()?.toString().trim();
    if (selection && selection.length > 0) {
      previewTapRef.current = null;
      return;
    }

    const tap = previewTapRef.current;
    previewTapRef.current = null;
    if (tap) {
      const currentScrollTop = previewScrollRef.current?.scrollTop ?? 0;
      const movedDistance = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
      if (
        tap.moved ||
        movedDistance > 8 ||
        Math.abs(currentScrollTop - tap.scrollTop) > 2
      ) {
        return;
      }
    }

    enterEditMode(focusTarget);
  };

  const recordBodySelection = () => {
    const el = textareaRef.current;
    if (!el) return;
    lastSelectionRef.current = {
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  };

  const dismissWikiPicker = (restoreFocus = false) => {
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');
    if (restoreFocus) {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  };

  useEffect(() => {
    setIsBodyFocused(false);
    setMoreMenuOpen(false);
    setMetadataOpen(false);
    setShowLinkPicker(false);
    setLinkSheetOpen(false);
    setConfirmDelete(false);
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');
    setTagDraft('');
    lastSelectionRef.current = null;
    previewTapRef.current = null;
    preSketchModeRef.current = 'preview';
    setBodyMode('preview');
  }, [note.id]);

  useEffect(() => {
    onBodyModeChange?.(bodyMode);
  }, [bodyMode, onBodyModeChange]);

  useEffect(() => {
    if (bodyMode !== 'edit') {
      setIsBodyFocused(false);
      setWikiPicker(null);
      setWikiQuery('');
      setWikiAlias('');
    }
  }, [bodyMode]);

  // Dismiss [[ link popover on click/tap outside or Escape (without modifying note text or closing parent overlays)
  useEffect(() => {
    if (wikiPicker === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        wikiPopoverRef.current &&
        !wikiPopoverRef.current.contains(target) &&
        !target?.closest('[data-markdown-link-btn]') &&
        !target?.closest('[data-touch-select-menu]')
      ) {
        setWikiPicker(null);
        setWikiQuery('');
        setWikiAlias('');
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setWikiPicker(null);
        setWikiQuery('');
        setWikiAlias('');
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [wikiPicker]);

  // Close More popover on outside click or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setConfirmDelete(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [moreMenuOpen]);

  const meta = NOTE_TYPE_META[note.type];

  const notesMap = useMemo(
    () => new Map(allNotes.map((n) => [n.id, n])),
    [allNotes]
  );

  const backlinks = useMemo(
    () => getBacklinks(note.id, allNotes),
    [note.id, allNotes]
  );

  const totalConnections = note.links.length + backlinks.length;

  const existingLinkedIdSet = useMemo(
    () => new Set(note.links.map((l) => l.targetId)),
    [note.links]
  );

  const linkableNotes = useMemo(() => {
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
      .slice(0, 8);
  }, [allNotes, note.id, note.links, linkSearch]);

  const wikiCandidates = useMemo(() => {
    if (wikiPicker === null) return [];
    const q = wikiQuery.trim().toLowerCase();
    const aliasHint = wikiAlias.trim().toLowerCase();
    const matches = allNotes
      .filter((n) => n.id !== note.id)
      .filter(
        (n) =>
          !q ||
          n.id.toLowerCase().includes(q) ||
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );

    // When opened with highlighted text as alias and empty search, float matching titles to top
    if (!q && aliasHint) {
      matches.sort((a, b) => {
        const aHit = a.title.toLowerCase().includes(aliasHint) ? 1 : 0;
        const bHit = b.title.toLowerCase().includes(aliasHint) ? 1 : 0;
        return bHit - aHit;
      });
    }

    return matches.slice(0, 12);
  }, [allNotes, note.id, wikiPicker, wikiQuery, wikiAlias]);

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart;
    lastSelectionRef.current = { start: cursor, end: e.target.selectionEnd };
    onUpdateNote(note.id, { content: val });

    const beforeCursor = val.slice(0, cursor);
    const lastOpen = beforeCursor.lastIndexOf('[[');
    const lastClose = beforeCursor.lastIndexOf(']]');

    if (lastOpen !== -1 && lastOpen > lastClose) {
      const fragment = beforeCursor.slice(lastOpen + 2);
      if (!fragment.includes('\n') && fragment.length <= 60) {
        const pipeIdx = fragment.indexOf('|');
        const nextQuery = pipeIdx >= 0 ? fragment.slice(0, pipeIdx) : fragment;
        setWikiPicker({ mode: 'typed', start: lastOpen, end: cursor });
        setWikiQuery(nextQuery);
        if (pipeIdx >= 0) {
          setWikiAlias(fragment.slice(pipeIdx + 1));
        } else if (wikiPicker === null) {
          setWikiAlias('');
        }
        setWikiHighlightIdx(0);
        return;
      }
    }
    if (wikiPicker !== null) {
      setWikiPicker(null);
      setWikiQuery('');
      setWikiAlias('');
    }
  };

  const insertWikiLink = (target: Note) => {
    if (wikiPicker === null) return;
    let replaceStart = Math.max(0, Math.min(wikiPicker.start, note.content.length));
    let replaceEnd = Math.max(replaceStart, Math.min(wikiPicker.end, note.content.length));

    if (wikiPicker.mode === 'typed') {
      const textarea = textareaRef.current;
      const rawCursor = textarea?.selectionStart ?? replaceEnd;
      if (note.content.slice(replaceStart, replaceStart + 2) !== '[[') {
        const fallbackOpen = note.content.lastIndexOf('[[', Math.max(0, rawCursor));
        if (fallbackOpen !== -1) {
          replaceStart = fallbackOpen;
          replaceEnd = Math.max(fallbackOpen + 2, rawCursor);
        }
      } else if (
        rawCursor > replaceEnd &&
        !note.content.slice(replaceEnd, rawCursor).includes('\n') &&
        !note.content.slice(replaceEnd, rawCursor).includes(']]')
      ) {
        replaceEnd = rawCursor;
      }
    }

    const before = note.content.slice(0, replaceStart);
    const after = note.content.slice(replaceEnd);
    const displayTitle = (target.title || target.id).replace(/[\[\]|]/g, '').trim();
    const cleanAlias = wikiAlias.replace(/[\[\]|]/g, '').trim();
    const insertion =
      cleanAlias && cleanAlias !== displayTitle
        ? `[[${displayTitle}|${cleanAlias}]]`
        : `[[${displayTitle}]]`;
    const nextContent = `${before}${insertion}${after}`;

    onUpdateNote(note.id, { content: nextContent });
    onAddLink(note.id, target.id, wikiRel);
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const nextPos = before.length + insertion.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
        lastSelectionRef.current = { start: nextPos, end: nextPos };
      }
    });
  };

  const handleSelectLinkedNoteFromSheet = (
    target: Note,
    relationship: LinkRelationship,
    mode: NoteLinkInsertMode
  ) => {
    onAddLink(note.id, target.id, relationship);

    if (mode === 'inline') {
      const displayTitle = (target.title || target.id)
        .replace(/[\[\]|]/g, '')
        .trim();
      const sel = lastSelectionRef.current;
      const start = Math.max(
        0,
        Math.min(sel?.start ?? note.content.length, note.content.length)
      );
      const end = Math.max(
        start,
        Math.min(sel?.end ?? start, note.content.length)
      );
      const before = note.content.slice(0, start);
      const after = note.content.slice(end);
      const needsLeadingSpace = before.length > 0 && !/[\s(\[{]$/.test(before);
      const needsTrailingSpace =
        after.length === 0 || !/^[\s.,;:!?)}\]]/.test(after);
      const token = `${needsLeadingSpace ? ' ' : ''}[[${displayTitle}]]${
        needsTrailingSpace ? ' ' : ''
      }`;
      const nextContent = `${before}${token}${after}`;
      const nextPos = before.length + token.length;

      onUpdateNote(note.id, { content: nextContent });
      setWikiPicker(null);
      setWikiQuery('');
      setWikiAlias('');
      lastSelectionRef.current = { start: nextPos, end: nextPos };

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextPos, nextPos);
        }
      });
    } else if (bodyMode === 'edit') {
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (wikiPicker !== null) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismissWikiPicker(true);
        return;
      }
      if (wikiCandidates.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setWikiHighlightIdx((prev) => (prev + 1) % wikiCandidates.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setWikiHighlightIdx(
            (prev) => (prev - 1 + wikiCandidates.length) % wikiCandidates.length
          );
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          insertWikiLink(wikiCandidates[wikiHighlightIdx] ?? wikiCandidates[0]);
        }
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      const pos = el.selectionStart;
      if (pos !== el.selectionEnd) return;
      const value = note.content;
      const lineStart = value.lastIndexOf('\n', pos - 1) + 1;
      const line = value.slice(lineStart, pos);

      // Exit list mode on empty list item
      const emptyMatch = line.match(/^(\s*)(\d+\.|[-*])\s*$/);
      if (emptyMatch) {
        e.preventDefault();
        const nextValue = value.slice(0, lineStart) + value.slice(pos);
        onUpdateNote(note.id, { content: nextValue });
        requestAnimationFrame(() => {
          textareaRef.current?.setSelectionRange(lineStart, lineStart);
        });
        return;
      }

      // Auto-continue numbered list
      const numMatch = line.match(/^(\s*)(\d+)\.\s+(.+)$/);
      if (numMatch) {
        e.preventDefault();
        const insertion = `\n${numMatch[1]}${Number(numMatch[2]) + 1}. `;
        const nextValue = value.slice(0, pos) + insertion + value.slice(pos);
        const nextPos = pos + insertion.length;
        onUpdateNote(note.id, { content: nextValue });
        requestAnimationFrame(() => {
          textareaRef.current?.setSelectionRange(nextPos, nextPos);
        });
        return;
      }

      // Auto-continue bullet list
      const bulletMatch = line.match(/^(\s*)([-*])\s+(.+)$/);
      if (bulletMatch) {
        e.preventDefault();
        const insertion = `\n${bulletMatch[1]}${bulletMatch[2]} `;
        const nextValue = value.slice(0, pos) + insertion + value.slice(pos);
        const nextPos = pos + insertion.length;
        onUpdateNote(note.id, { content: nextValue });
        requestAnimationFrame(() => {
          textareaRef.current?.setSelectionRange(nextPos, nextPos);
        });
      }
    }
  };

  const handleEditorToolbarAction = (action: EditorToolbarAction) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? note.content.length;
    const end = textarea?.selectionEnd ?? start;

    if (action === 'newline') {
      const nextValue = `${note.content.slice(0, start)}\n${note.content.slice(end)}`;
      const nextPos = start + 1;
      onUpdateNote(note.id, { content: nextValue });
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextPos, nextPos);
        }
      });
      return;
    }

    if (action === 'backspace') {
      if (start === end && start === 0) return;
      const cutStart = start === end ? start - 1 : start;
      const nextValue = `${note.content.slice(0, cutStart)}${note.content.slice(end)}`;
      onUpdateNote(note.id, { content: nextValue });
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(cutStart, cutStart);
        }
      });
      return;
    }

    if (action === 'deleteWord') {
      if (start === end && start === 0) return;
      let cutStart = start;
      if (start === end) {
        const before = note.content.slice(0, start);
        const trimmed = before.replace(/\s+$/, '');
        const wordIdx = trimmed.search(/\S+$/);
        cutStart =
          wordIdx >= 0
            ? trimmed.lastIndexOf(' ', trimmed.length - 1) + 1
            : 0;
        cutStart = Math.max(0, Math.min(cutStart, start - 1));
      }
      const nextValue = `${note.content.slice(0, cutStart)}${note.content.slice(end)}`;
      onUpdateNote(note.id, { content: nextValue });
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(cutStart, cutStart);
        }
      });
      return;
    }

    handleMarkdownFormat(action);
  };

  const handleMarkdownFormat = (action: MarkdownFormatAction) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? note.content.length;
    const end = textarea?.selectionEnd ?? start;

    if (action === 'link') {
      // If cursor is already inside an open `[[...` trigger, anchor to it without modifying text
      if (start === end) {
        const beforeStart = note.content.slice(0, start);
        const lastOpen = beforeStart.lastIndexOf('[[');
        const lastClose = beforeStart.lastIndexOf(']]');
        if (lastOpen !== -1 && lastOpen > lastClose) {
          const frag = beforeStart.slice(lastOpen + 2);
          if (!frag.includes('\n') && frag.length <= 60) {
            const pipeIdx = frag.indexOf('|');
            setWikiPicker({ mode: 'typed', start: lastOpen, end: start });
            setWikiQuery(pipeIdx >= 0 ? frag.slice(0, pipeIdx) : frag);
            setWikiAlias(pipeIdx >= 0 ? frag.slice(pipeIdx + 1) : '');
            setWikiHighlightIdx(0);
            return;
          }
        }
      }

      // Open picker anchored to current cursor/selection WITHOUT mutating note text until a note is chosen
      const rawSelected = note.content.slice(start, end);
      if (end > start && !rawSelected.includes('\n') && rawSelected.trim().length > 0) {
        const leadingSpaces = rawSelected.length - rawSelected.trimStart().length;
        const trailingSpaces = rawSelected.length - rawSelected.trimEnd().length;
        const trimStart = start + leadingSpaces;
        const trimEnd = end - trailingSpaces;
        setWikiPicker({ mode: 'toolbar', start: trimStart, end: trimEnd });
        setWikiAlias(rawSelected.trim());
      } else {
        setWikiPicker({ mode: 'toolbar', start, end: start });
        setWikiAlias('');
      }
      setWikiQuery('');
      setWikiHighlightIdx(0);
      return;
    }

    const result = applyMarkdownFormat(note.content, start, end, action);
    onUpdateNote(note.id, { content: result.nextValue });
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(
          result.selectionStart,
          result.selectionEnd
        );
      }
    });
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (note.tags.length >= 3) {
      setTagDraft('');
      return;
    }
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
    onUpdateNote(note.id, {
      tags: note.tags.filter((t) => t !== tagToRemove),
    });
  };

  const handleTypeSwitch = (nextType: NoteType) => {
    onUpdateNote(note.id, { type: nextType });
  };

  const handleInsertSketch = (sketch: NoteSketch) => {
    onUpdateNote(note.id, {
      sketches: [...(note.sketches ?? []), sketch],
    });
    setBodyMode(preSketchModeRef.current);
  };

  const handleRemoveSketch = (sketchId: string) => {
    const remaining = (note.sketches ?? []).filter((s) => s.id !== sketchId);
    onUpdateNote(note.id, {
      sketches: remaining.length > 0 ? remaining : undefined,
    });
  };

  const PRINT_CHAR_LIMIT = 500;
  const contentLength = note.content.length;
  const showPrintCutoff =
    showPrintGuides && contentLength >= Math.floor(PRINT_CHAR_LIMIT * 0.8);
  const printOverflow = contentLength - PRINT_CHAR_LIMIT;

  const relationshipCounts = useMemo(() => {
    const counts: Record<LinkRelationship, number> = {
      supports: 0,
      disagrees: 0,
      structure: 0,
      related: 0,
    };
    for (const l of note.links) {
      if (l.relationship in counts) counts[l.relationship] += 1;
    }
    for (const b of backlinks) {
      if (b.relationship in counts) counts[b.relationship] += 1;
    }
    return counts;
  }, [note.links, backlinks]);

  const hasDirCounts = note.links.length > 0 || backlinks.length > 0;
  const hasRelCounts =
    relationshipCounts.structure > 0 ||
    relationshipCounts.related > 0 ||
    relationshipCounts.supports > 0 ||
    relationshipCounts.disagrees > 0;

  return (
    <article
      className={`relative flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_14px_40px_-14px_rgba(0,0,0,0.08)] overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none ${
        lockedHeight
          ? bodyMode === 'edit'
            ? 'min-h-[450px] h-[min(68dvh,720px)] sm:h-[min(70dvh,760px)]'
            : 'h-[450px] sm:h-[480px]'
          : ''
      }`}
    >
      {/* Calm Minimalist Card Header: Type Pill + Sketch + Preview + More */}
      <div
        className={`${
          bodyMode === 'sketch' ? 'hidden' : 'flex'
        } shrink-0 items-center justify-between gap-2 px-4 sm:px-7 py-3 border-b border-[var(--border)]/70`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <TouchSelect
            id={`note-type-${note.id}`}
            options={NOTE_TYPE_SELECT_OPTIONS}
            value={note.type}
            onChange={handleTypeSwitch}
            ariaLabel="Note type"
            menuMinWidth={196}
            triggerPrefix={
              <NoteTypeIcon type={note.type} className="w-4 h-4" inheritColor />
            }
            triggerClassName={`inline-flex items-center justify-between gap-2 pl-3 pr-2.5 min-h-[40px] rounded-lg border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15 ${meta.badgeClass}`}
          />

          {note.status === 'archived' && (
            <span className="text-sm text-[var(--text-secondary)] font-medium whitespace-nowrap">
              Archived
            </span>
          )}
        </div>

        {/* Essential Controls + More Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {bodyMode === 'edit' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                recordBodySelection();
                setLinkSheetOpen(true);
              }}
              aria-haspopup="dialog"
              aria-label="Link note"
              title="Link note"
              className="inline-flex items-center gap-2 px-3.5 min-h-[44px] text-sm font-medium rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <IconLinkPlus className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">Link</span>
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (bodyMode === 'sketch') {
                commitSketchAndSwitch(preSketchModeRef.current);
              } else {
                preSketchModeRef.current = bodyMode;
                setBodyMode('sketch');
              }
            }}
            aria-pressed={bodyMode === 'sketch'}
            aria-label="Sketch"
            className={`inline-flex items-center justify-center gap-2 w-9 h-9 rounded-lg md:w-auto md:h-auto md:px-3.5 md:min-h-[44px] text-sm font-medium md:rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              bodyMode === 'sketch'
                ? 'theme-cta'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
            }`}
            title="Sketch"
          >
            <IconBrush className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
            <span className="hidden md:inline">Sketch</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (bodyMode === 'preview') {
                enterEditMode('body');
              } else if (bodyMode === 'sketch') {
                commitSketchAndSwitch('preview');
              } else {
                setBodyMode('preview');
              }
            }}
            aria-pressed={bodyMode === 'edit'}
            aria-label={bodyMode === 'preview' ? 'Edit' : 'Preview'}
            className={`inline-flex items-center justify-center gap-2 w-9 h-9 rounded-lg md:w-auto md:h-auto md:px-3.5 md:min-h-[44px] text-sm font-medium md:rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              bodyMode === 'edit'
                ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
            }`}
            title={bodyMode === 'preview' ? 'Edit' : 'Preview'}
          >
            {bodyMode === 'sketch' ? null : bodyMode === 'preview' ? (
              <>
                <IconPencil className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span className="hidden md:inline">Edit</span>
              </>
            ) : (
              <>
                <IconEye className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span className="hidden md:inline">Preview</span>
              </>
            )}
          </button>

          <span className="w-px h-4 bg-[var(--border)] mx-1 md:hidden" aria-hidden="true" />

          {/* Secondary Actions Popover Menu (•••) */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen((v) => !v);
                setConfirmDelete(false);
              }}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="More note actions"
              title="More actions & note info"
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg md:min-h-[44px] md:min-w-[44px] md:rounded-xl transition-colors cursor-pointer shrink-0 ${
                moreMenuOpen
                  ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <IconDots className="w-5 h-5" stroke={1.75} />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                aria-label="Card actions"
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                className="absolute right-0 top-[calc(100%+6px)] z-40 w-64 max-h-[340px] overflow-y-auto overscroll-contain rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_20px_48px_-12px_rgba(0,0,0,0.18)] py-2"
              >
                {/* Zettelkasten ID & Date */}
                <div className="px-4 py-2.5 border-b border-[var(--border)]/70 flex items-center justify-between gap-2 text-sm">
                  <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                    {note.id}
                  </span>
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    {formatShortDate(note.updatedAt)}
                  </span>
                </div>

                <div className="py-1">
                  {(note.type === 'fleeting' || note.type === 'literature') && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenDistill(note);
                      }}
                      className="w-full px-4 min-h-[44px] flex items-center gap-3 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                    >
                      <IconSparkles
                        className="w-4 h-4 shrink-0"
                        stroke={1.75}
                        style={{ color: 'var(--perm-accent)' }}
                        aria-hidden="true"
                      />
                      <span>Distill to Permanent</span>
                    </button>
                  )}

                  {onTogglePrintGuides && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={showPrintGuides}
                      onClick={() => {
                        onTogglePrintGuides();
                        setMoreMenuOpen(false);
                      }}
                      className="w-full px-4 min-h-[44px] flex items-center justify-between gap-3 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-3">
                        <IconFrame
                          className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                          stroke={1.75}
                          aria-hidden="true"
                        />
                        <span>Print Guides</span>
                      </span>
                      <span
                        className={`text-xs font-mono ${
                          showPrintGuides
                            ? 'text-[var(--perm-accent)] font-semibold'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {showPrintGuides ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}

                  {onPrintSingleCard && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onPrintSingleCard(note.id);
                      }}
                      className="w-full px-4 min-h-[44px] flex items-center gap-3 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                    >
                      <IconPrinter
                        className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                        stroke={1.75}
                        aria-hidden="true"
                      />
                      <span>Print Index Card</span>
                    </button>
                  )}

                  {onOpenHelp && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenHelp();
                      }}
                      className="w-full px-4 min-h-[44px] flex items-center gap-3 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                    >
                      <IconHelp
                        className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                        stroke={1.75}
                        aria-hidden="true"
                      />
                      <span>MentalKasten Guide</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onUpdateNote(note.id, {
                        status: note.status === 'archived' ? 'active' : 'archived',
                      });
                      setMoreMenuOpen(false);
                    }}
                    className="w-full px-4 min-h-[44px] flex items-center gap-3 text-left text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                  >
                    {note.status === 'archived' ? (
                      <>
                        <IconRestore
                          className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                          stroke={1.75}
                          aria-hidden="true"
                        />
                        <span>Restore from Archive</span>
                      </>
                    ) : (
                      <>
                        <IconArchive
                          className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                          stroke={1.75}
                          aria-hidden="true"
                        />
                        <span>Archive Note</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="pt-1 border-t border-[var(--border)]/70">
                  {confirmDelete ? (
                    <div className="px-3 py-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onDeleteNote(note.id);
                        }}
                        className="flex-1 min-h-[44px] px-3 text-sm font-medium text-white rounded-xl transition-colors cursor-pointer"
                        style={{ backgroundColor: 'var(--danger-fg)' }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-xl cursor-pointer"
                        aria-label="Cancel delete"
                      >
                        <IconX className="w-4 h-4" stroke={1.75} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setConfirmDelete(true)}
                      className="w-full px-4 min-h-[44px] flex items-center gap-3 text-left text-sm font-medium hover:bg-[var(--danger-bg)] transition-colors cursor-pointer"
                      style={{ color: 'var(--danger-fg)' }}
                    >
                      <IconTrash className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                      <span>Delete Card</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Relative wrapper around body so the [[ link popover sits cleanly above the toolbar without clipping */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {/* Main Card Body — Title & Prose Hero */}
        <div
          className={`flex-1 flex flex-col px-5 sm:px-8 ${
            lockedHeight
              ? 'min-h-0 pt-5 pb-3 overflow-hidden'
              : compact
              ? 'min-h-[280px] pt-6 pb-5'
              : 'min-h-[340px] pt-6 pb-5'
          }`}
        >
          {bodyMode === 'sketch' ? null : bodyMode === 'preview' ? (
            <h2
              onPointerDown={handlePreviewPointerDown}
              onPointerMove={handlePreviewPointerMove}
              onClick={(e) => handlePreviewTapToEdit(e, 'title')}
              className="shrink-0 w-full font-serif text-[22px] sm:text-[26px] font-medium tracking-tight leading-snug text-[var(--text-primary)] mb-2 py-1 cursor-text"
            >
              {note.title?.trim() ? (
                note.title
              ) : (
                <span className="text-[var(--text-muted)] font-normal">Untitled note</span>
              )}
            </h2>
          ) : (
            <input
              ref={titleInputRef}
              type="text"
              value={note.title}
              onChange={(e) => onUpdateNote(note.id, { title: e.target.value })}
              placeholder="Untitled note..."
              className="shrink-0 w-full bg-transparent font-serif text-[22px] sm:text-[26px] font-medium tracking-tight leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none mb-2 py-1 scroll-mt-20"
            />
          )}

          {/* Borderless, Editorial Source Line for Literature Notes */}
          {bodyMode === 'sketch' ? null : bodyMode === 'preview' ? (
            note.source?.trim() ? (
              <div
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onClick={(e) => handlePreviewTapToEdit(e, 'body')}
                className="shrink-0 flex items-center gap-2 mb-3 pb-2 border-b border-[var(--border)]/50 cursor-text"
              >
                <IconBook
                  className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                  stroke={1.75}
                  aria-hidden="true"
                />
                <p className="w-full text-sm italic text-[var(--text-secondary)] leading-snug">
                  {note.source}
                </p>
              </div>
            ) : null
          ) : (
            (note.type === 'literature' || note.source) && (
              <div className="shrink-0 flex items-center gap-2 mb-3 pb-2 border-b border-[var(--border)]/50">
                <IconBook
                  className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                  stroke={1.75}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={note.source ?? ''}
                  onChange={(e) => onUpdateNote(note.id, { source: e.target.value })}
                  placeholder="Add source citation (book, article, URL, timestamp)..."
                  className="w-full bg-transparent text-sm italic text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none min-h-[36px]"
                />
              </div>
            )
          )}

          {/* Formatting Toolbar (shown only in Edit mode, above keyboard) */}
          {bodyMode === 'edit' && (
            <div className="shrink-0 mb-2 pt-2 border-t border-[var(--border)]/50">
              <MarkdownEditorToolbar onAction={handleEditorToolbarAction} />
            </div>
          )}

          {/* Body Mode: Preview (default), Edit, or Sketch Canvas */}
          <div className="relative flex-1 min-h-0 flex flex-col mt-1">
            {bodyMode === 'sketch' ? (
              <div
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerMove={(e) => e.stopPropagation()}
                className="flex-1 min-h-0 flex flex-col overflow-hidden overscroll-contain paper-scroll"
              >
                <SketchCanvas
                  ref={sketchCanvasRef}
                  compact={compact || lockedHeight}
                  onInsertSketch={handleInsertSketch}
                  onCancel={() => setBodyMode(preSketchModeRef.current)}
                />
              </div>
            ) : bodyMode === 'preview' ? (
              <div
                ref={previewScrollRef}
                onWheel={(e) => {
                  if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight + 1) {
                    e.stopPropagation();
                  }
                }}
                onTouchMove={(e) => {
                  if (e.currentTarget.scrollHeight > e.currentTarget.clientHeight + 1) {
                    e.stopPropagation();
                  }
                }}
                onPointerDown={(e) => {
                  handlePreviewPointerDown(e);
                  if (
                    e.pointerType !== 'mouse' &&
                    e.currentTarget.scrollHeight > e.currentTarget.clientHeight + 1
                  ) {
                    e.stopPropagation();
                  }
                }}
                onPointerMove={(e) => {
                  handlePreviewPointerMove(e);
                  if (
                    e.pointerType !== 'mouse' &&
                    e.currentTarget.scrollHeight > e.currentTarget.clientHeight + 1
                  ) {
                    e.stopPropagation();
                  }
                }}
                onClick={(e) => handlePreviewTapToEdit(e, 'body')}
                className={`flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll pr-1 cursor-text ${
                  lockedHeight ? '' : 'max-h-[55dvh]'
                }`}
              >
                {(() => {
                  const previewPages = showPrintGuides
                    ? paginateMarkdownContent(note.content, PRINT_CHAR_LIMIT)
                    : [note.content];
                  if (previewPages.length <= 1) {
                    return (
                      <MarkdownView
                        content={note.content}
                        notesMap={notesMap}
                        sketches={note.sketches}
                        onNavigateNote={onNavigateNote}
                      />
                    );
                  }
                  return previewPages.map((chunk, idx) => (
                    <React.Fragment key={idx}>
                      <MarkdownView
                        content={chunk}
                        notesMap={notesMap}
                        sketches={idx === previewPages.length - 1 ? note.sketches : undefined}
                        onNavigateNote={onNavigateNote}
                      />
                      {idx < previewPages.length - 1 && (
                        <div
                          aria-live="polite"
                          className="my-3 flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-[var(--text-muted)] print:hidden"
                        >
                          <span className="flex-1 border-t border-dashed border-[var(--border-strong)]" />
                          <span>
                            Continues on Card {idx + 2} ({idx + 2}/{previewPages.length})
                          </span>
                          <span className="flex-1 border-t border-dashed border-[var(--border-strong)]" />
                        </div>
                      )}
                    </React.Fragment>
                  ));
                })()}
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={note.content}
                onChange={handleContentChange}
                onKeyDown={handleTextareaKeyDown}
                onSelect={recordBodySelection}
                onKeyUp={recordBodySelection}
                onClick={recordBodySelection}
                onFocus={() => setIsBodyFocused(true)}
                onBlur={() => {
                  recordBodySelection();
                  setIsBodyFocused(false);
                }}
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'mouse') e.stopPropagation();
                }}
                onPointerMove={(e) => {
                  if (e.pointerType !== 'mouse') e.stopPropagation();
                }}
                placeholder="Write in Markdown (or use Apple Pencil Scribble)... Type [[ to link a note."
                rows={compact || lockedHeight ? 6 : 10}
                className="w-full flex-1 min-h-0 overflow-y-auto overscroll-contain bg-transparent resize-none text-base leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none paper-scroll py-1 scroll-mt-20"
              />
            )}
          </div>
        </div>

        {/* [[ Wikilink Autocomplete Popover (anchored cleanly above toolbar, never clipped) */}
        {wikiPicker !== null && bodyMode === 'edit' && (
          <WikiLinkPopover
            mode={wikiPicker.mode}
            query={wikiQuery}
            alias={wikiAlias}
            candidates={wikiCandidates}
            highlightIdx={wikiHighlightIdx}
            relationship={wikiRel}
            onQueryChange={setWikiQuery}
            onAliasChange={setWikiAlias}
            onRelationshipChange={setWikiRel}
            onSelectNote={insertWikiLink}
            onHighlightChange={setWikiHighlightIdx}
            onDismiss={() => dismissWikiPicker(true)}
            popoverRef={wikiPopoverRef}
            idPrefix={note.id}
          />
        )}
      </div>

      {/* Attached Transparent Sketches (positioned below editor for immediate toolbar access) */}
      {bodyMode !== 'sketch' && (
        <div className="px-5 sm:px-8 pb-3 shrink-0 empty:hidden">
          <SketchGallery
            sketches={note.sketches}
            legacyAttachment={note.attachment}
            noteTitle={note.title || undefined}
            editable={bodyMode === 'edit'}
            compact={lockedHeight}
            onRemoveSketch={handleRemoveSketch}
            onRemoveLegacyAttachment={() =>
              onUpdateNote(note.id, { attachment: undefined })
            }
          />
        </div>
      )}

      {/* Metadata Footer Bar: opens Overlay Sheet in Rolodex, or expands inline in Slip Box */}
      <div
        className={`${
          bodyMode === 'sketch' ? 'hidden' : ''
        } shrink-0 border-t border-[var(--border)]/70 rounded-b-2xl overflow-hidden bg-[var(--surface-muted)]/35`}
      >
        <div className="w-full px-5 sm:px-8 min-h-[52px] flex items-center justify-between gap-3">
          {/* Left: Manage tags trigger + clickable #tag search buttons */}
          <div className="flex items-center gap-1.5 min-w-0 font-mono text-xs text-[var(--text-muted)]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setTagsModalOpen(true);
              }}
              aria-label="Manage tags"
              title="Manage tags"
              className="w-8 h-8 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
            >
              <IconTag className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
            </button>
            {note.tags.length === 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTagsModalOpen(true);
                }}
                className="font-sans text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Add tags
              </button>
            ) : (
              <div className="flex items-center gap-2 min-w-0 truncate">
                {note.tags.slice(0, 3).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTagClick?.(tag);
                    }}
                    title={`Search tag #${tag}`}
                    className="truncate hover:text-[var(--text-primary)] hover:underline underline-offset-2 cursor-pointer transition-colors"
                  >
                    #{tag}
                  </button>
                ))}
                {note.tags.length > 3 && (
                  <span className="shrink-0 text-[var(--text-muted)]/80">
                    +{note.tags.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Right: Sibling trigger button for Connections modal */}
          <button
            type="button"
            onClick={() => setConnectionsModalOpen(true)}
            aria-haspopup="dialog"
            aria-label="Connections"
            className="group flex-1 flex items-center justify-end gap-1.5 min-h-[44px] text-xs font-mono tabular-nums text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span className="w-8 h-8 min-w-[32px] min-h-[32px] inline-flex items-center justify-center rounded-lg text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0">
              <IconLink className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
            </span>
            {note.links.length > 0 && (
              <span
                className="inline-flex items-center gap-1"
                title={`${note.links.length} outgoing`}
                aria-label={`${note.links.length} outgoing ${
                  note.links.length === 1 ? 'link' : 'links'
                }`}
              >
                <IconArrowUpRight className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                <span>{note.links.length}</span>
              </span>
            )}
            {backlinks.length > 0 && (
              <span
                className="inline-flex items-center gap-1"
                title={`${backlinks.length} ${
                  backlinks.length === 1 ? 'backlink' : 'backlinks'
                }`}
                aria-label={`${backlinks.length} ${
                  backlinks.length === 1 ? 'backlink' : 'backlinks'
                }`}
              >
                <IconArrowDownLeft className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                <span>{backlinks.length}</span>
              </span>
            )}
            <IconChevronRight
              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                !onOpenMetadataSheet && metadataOpen ? 'rotate-90' : ''
              }`}
              stroke={1.75}
              aria-hidden="true"
            />
          </button>
        </div>

        {!onOpenMetadataSheet && metadataOpen && (
          <div className="px-5 sm:px-8 pb-5 pt-2 border-t border-[var(--border)]/60 space-y-5 bg-[var(--surface-muted)]/40">
            {/* Tags Editor */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-[var(--text-primary)]">Tags</div>
              <div className="flex flex-wrap items-center gap-2">
                {note.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 min-h-[40px] rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-secondary)] text-sm font-medium"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer"
                      aria-label={`Remove tag ${tag}`}
                    >
                      <IconX className="w-3.5 h-3.5" stroke={1.75} />
                    </button>
                  </span>
                ))}
                {note.tags.length < 3 ? (
                  <form onSubmit={handleAddTag} className="inline-flex items-center">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="+ Add tag"
                      className="w-36 min-h-[44px] bg-[var(--surface)] border border-dashed border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] px-3.5 rounded-full focus:outline-none focus:border-[var(--text-primary)] focus:w-44 transition-all"
                    />
                  </form>
                ) : (
                  <span className="text-xs text-[var(--text-muted)] px-2">
                    Max 3 tags per note
                  </span>
                )}
              </div>
            </div>

            {/* Connections (Outgoing Links & Backlinks) */}
            <div className="space-y-3 pt-3 border-t border-[var(--border)]/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    Connections
                  </span>
                  <span className="text-xs text-[var(--text-secondary)] font-normal tabular-nums">
                    {note.links.length} outgoing, {backlinks.length}{' '}
                    {backlinks.length === 1 ? 'backlink' : 'backlinks'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowLinkPicker((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-full shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconPlus className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                  <span>Link Note</span>
                </button>
              </div>

              {/* Manual Typed Link Picker */}
              {showLinkPicker && (
                <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <TouchSelect
                      options={RELATIONSHIP_SELECT_OPTIONS}
                      value={linkRelationship}
                      onChange={setLinkRelationship}
                      ariaLabel="Link relationship type"
                      triggerClassName="inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface-muted)]/60 border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15"
                    />
                    <input
                      type="text"
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                      placeholder="Search note by ID or title..."
                      className="flex-1 min-w-[160px] text-sm bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3.5 min-h-[44px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLinkPicker(false)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-xl cursor-pointer"
                      aria-label="Close link picker"
                    >
                      <IconX className="w-4 h-4" stroke={1.75} />
                    </button>
                  </div>
                  {linkableNotes.length === 0 ? (
                    <p className="text-sm text-[var(--text-muted)] py-1 px-1">
                      No unlinked notes match your query.
                    </p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border)]/60">
                      {linkableNotes.map((target) => (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() => {
                            onAddLink(note.id, target.id, linkRelationship);
                            setLinkSearch('');
                            setShowLinkPicker(false);
                          }}
                          className="w-full text-left py-2.5 px-2.5 flex items-center justify-between gap-2 text-sm hover:bg-[var(--surface-muted)]/60 rounded-xl transition-colors cursor-pointer min-h-[44px]"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="font-mono tabular-nums text-xs bg-[var(--surface-muted)] text-[var(--text-primary)] px-2 py-0.5 rounded shrink-0">
                              {target.id}
                            </span>
                            <span className="truncate text-[var(--text-primary)] font-medium">
                              {target.title}
                            </span>
                          </span>
                          <span className="text-sm text-[var(--text-secondary)] shrink-0">
                            + {RELATIONSHIP_META[linkRelationship].label}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Outgoing Links & Backlinks */}
              {(note.links.length > 0 || backlinks.length > 0) && (
                <div className="space-y-4 pt-1">
                  {note.links.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        Links
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {note.links.map((link) => {
                          const target = notesMap.get(link.targetId);
                          const relMeta = RELATIONSHIP_META[link.relationship];
                          return (
                            <div
                              key={`${link.targetId}-${link.relationship}`}
                              className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 min-h-[44px] rounded-full border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-sm text-[var(--text-primary)] transition-colors max-w-full"
                            >
                              <button
                                type="button"
                                onClick={() => target && onNavigateNote(target.id)}
                                className="inline-flex items-center gap-2 min-w-0 cursor-pointer min-h-[42px]"
                                title={
                                  target ? `${relMeta.label}: ${target.title}` : link.targetId
                                }
                              >
                                <span
                                  className="font-medium shrink-0"
                                  style={{ color: relMeta.colorVar }}
                                >
                                  {relMeta.label}
                                </span>
                                <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)] shrink-0">
                                  {link.targetId}
                                </span>
                                <span className="truncate max-w-[180px] font-medium text-[var(--text-primary)]">
                                  {target ? target.title : 'Missing note'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveLink(note.id, link.targetId)}
                                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer shrink-0"
                                title="Remove link"
                                aria-label={`Remove link to ${link.targetId}`}
                              >
                                <IconX className="w-3.5 h-3.5" stroke={1.75} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {backlinks.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        Backlinks
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {backlinks.map(({ sourceNote, relationship }) => {
                          const relMeta = RELATIONSHIP_META[relationship];
                          return (
                            <button
                              key={`${sourceNote.id}-${relationship}`}
                              type="button"
                              onClick={() => onNavigateNote(sourceNote.id)}
                              className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-full border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] text-sm text-[var(--text-primary)] transition-colors cursor-pointer max-w-full"
                            >
                              <IconArrowUpRight
                                className="w-3.5 h-3.5 shrink-0"
                                stroke={1.75}
                                style={{ color: relMeta.colorVar }}
                                aria-hidden="true"
                              />
                              <span
                                className="font-medium shrink-0"
                                style={{ color: relMeta.colorVar }}
                              >
                                {relMeta.inverseLabel}
                              </span>
                              <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)] shrink-0">
                                {sourceNote.id}
                              </span>
                              <span className="truncate max-w-[180px] font-medium text-[var(--text-primary)]">
                                {sourceNote.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {/* Dedicated Tags Modal (portaled to escape 3D Rolodex transform context) */}
      {tagsModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Manage tags"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setTagsModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]/70">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">Tags</h3>
                <button
                  type="button"
                  onClick={() => setTagsModalOpen(false)}
                  aria-label="Close tags modal"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <IconX className="w-5 h-5" stroke={1.75} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {note.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 min-h-[40px] rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-primary)] text-sm font-medium"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] cursor-pointer"
                        aria-label={`Remove tag ${tag}`}
                      >
                        <IconX className="w-3.5 h-3.5" stroke={1.75} />
                      </button>
                    </span>
                  ))}
                  {note.tags.length === 0 && (
                    <p className="text-sm text-[var(--text-muted)]">No tags yet.</p>
                  )}
                </div>
                {note.tags.length < 3 ? (
                  <form onSubmit={handleAddTag} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="Add a tag..."
                      autoFocus
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
                    />
                    <button
                      type="submit"
                      className="px-4 min-h-[44px] rounded-xl text-sm font-medium theme-cta cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">Max 3 tags per note</p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Dedicated Connections Modal (portaled to escape 3D Rolodex transform context) */}
      {connectionsModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Connections"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setConnectionsModalOpen(false)}
          >
          <div
            className="w-full max-w-lg max-h-[80dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]/70 shrink-0">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">Connections</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    recordBodySelection();
                    setLinkSheetOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-sm font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] hover:bg-[var(--border)]/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconLinkPlus className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Link Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConnectionsModalOpen(false)}
                  aria-label="Close connections modal"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  <IconX className="w-5 h-5" stroke={1.75} />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-5">
              {note.links.length === 0 && backlinks.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No connections yet. Click Link Note to connect this note to another.
                </p>
              ) : (
                <>
                  {note.links.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        <IconArrowUpRight className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                        <span>Links</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {note.links.map((link) => {
                          const target = notesMap.get(link.targetId);
                          const relMeta = RELATIONSHIP_META[link.relationship];
                          const RelIcon = RELATIONSHIP_ICON[link.relationship];
                          return (
                            <div
                              key={`${link.targetId}-${link.relationship}`}
                              className="inline-flex items-center gap-1.5 pl-3.5 pr-1.5 min-h-[44px] rounded-full border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-primary)] max-w-full"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setConnectionsModalOpen(false);
                                  target && onNavigateNote(target.id);
                                }}
                                className="inline-flex items-center gap-2 min-w-0 cursor-pointer min-h-[42px]"
                              >
                                <RelIcon
                                  className="w-3.5 h-3.5 shrink-0"
                                  stroke={1.75}
                                  style={{ color: relMeta.colorVar }}
                                  aria-hidden="true"
                                />
                                <span
                                  className="font-medium shrink-0"
                                  style={{ color: relMeta.colorVar }}
                                >
                                  {relMeta.label}
                                </span>
                                <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)] shrink-0">
                                  {link.targetId}
                                </span>
                                <span className="truncate max-w-[180px] font-medium text-[var(--text-primary)]">
                                  {target ? target.title : 'Missing note'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveLink(note.id, link.targetId)}
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer shrink-0"
                                aria-label={`Remove link to ${link.targetId}`}
                              >
                                <IconX className="w-3.5 h-3.5" stroke={1.75} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {backlinks.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        <IconArrowDownLeft className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
                        <span>Backlinks</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {backlinks.map(({ sourceNote, relationship }) => {
                          const relMeta = RELATIONSHIP_META[relationship];
                          const RelIcon = RELATIONSHIP_ICON[relationship];
                          return (
                            <button
                              key={`${sourceNote.id}-${relationship}`}
                              type="button"
                              onClick={() => {
                                setConnectionsModalOpen(false);
                                onNavigateNote(sourceNote.id);
                              }}
                              className="inline-flex items-center gap-2 px-3.5 min-h-[44px] rounded-full border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-primary)] cursor-pointer max-w-full"
                            >
                              <RelIcon
                                className="w-3.5 h-3.5 shrink-0"
                                stroke={1.75}
                                style={{ color: relMeta.colorVar }}
                                aria-hidden="true"
                              />
                              <span
                                className="font-medium shrink-0"
                                style={{ color: relMeta.colorVar }}
                              >
                                {relMeta.inverseLabel}
                              </span>
                              <span className="font-mono tabular-nums text-xs text-[var(--text-secondary)] shrink-0">
                                {sourceNote.id}
                              </span>
                              <span className="truncate max-w-[180px] font-medium text-[var(--text-primary)]">
                                {sourceNote.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
        )}

      <NoteLinkPickerSheet
        isOpen={linkSheetOpen}
        notes={allNotes}
        currentNoteId={note.id}
        existingLinkedIds={existingLinkedIdSet}
        onSelectNote={handleSelectLinkedNoteFromSheet}
        onClose={() => setLinkSheetOpen(false)}
      />
    </article>
  );
};
