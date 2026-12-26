import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconBrush,
  IconCheck,
  IconCircleCheck,
  IconCopy,
  IconDownload,
  IconEraser,
  IconEye,
  IconFilePlus,
  IconGitBranch,
  IconGripVertical,
  IconLink,
  IconPencil,
  IconPlus,
  IconSearch,
  IconStack2,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  countWords,
  getDirectCluster,
  NOTE_TYPE_META,
  RELATIONSHIP_META,
  sortNotesForDeck,
} from '../lib/zettel';
import {
  LinkRelationship,
  Note,
  NoteSketch,
  NoteType,
  PrintOptions,
  WorkbenchDraft,
} from '../types/note';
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
import { NoteTypeIcon } from './NoteTypeIcon';
import { SketchCanvas } from './SketchCanvas';
import { SketchGallery } from './SketchGallery';
import { WikiLinkPopover } from './WikiLinkPopover';

interface WorkbenchViewProps {
  notes: Note[];
  noteOrder: string[];
  draft: WorkbenchDraft;
  onUpdateDraft: (patch: Partial<WorkbenchDraft>) => void;
  onSaveDraftAsCard: () => void;
  onInspectNoteInSlipBox: (noteId: string) => void;
  showPrintGuides?: boolean;
  printOptions?: Pick<PrintOptions, 'showTags' | 'showLinks' | 'showSource' | 'showAttachment'>;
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

function formatSnippetForDraft(note: Note): string {
  const cleanBody = note.content.trim();
  const sourceLine = note.source ? `\n*Source: ${note.source}*` : '';
  return `\n### ${note.title} ([[${note.id}]])\n${cleanBody}${sourceLine}\n`;
}

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  notes,
  noteOrder,
  draft,
  onUpdateDraft,
  onSaveDraftAsCard,
  onInspectNoteInSlipBox,
  showPrintGuides = false,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'cluster' | 'all'>('cluster');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | NoteType>('all');
  const [isPreview, setIsPreview] = useState(true);
  const [isSketching, setIsSketching] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const isFirstDraftRender = useRef(true);

  useEffect(() => {
    if (isFirstDraftRender.current) {
      isFirstDraftRender.current = false;
      return;
    }
    setSaveStatus('saving');
    const timer = window.setTimeout(() => setSaveStatus('saved'), 650);
    return () => window.clearTimeout(timer);
  }, [draft.title, draft.content, draft.sketches]);
  const [justInsertedId, setJustInsertedId] = useState<string | null>(null);
  const [outlineJustInserted, setOutlineJustInserted] = useState(false);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [isDraftFocused, setIsDraftFocused] = useState(false);
  const [wikiPicker, setWikiPicker] = useState<{
    mode: 'typed' | 'toolbar';
    start: number;
    end: number;
  } | null>(null);
  const [wikiQuery, setWikiQuery] = useState('');
  const [wikiAlias, setWikiAlias] = useState('');
  const [wikiHighlightIdx, setWikiHighlightIdx] = useState(0);

  const draftTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = draftTextareaRef.current;
    if (!el || isPreview || isSketching) return;
    const resize = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [draft.content, isPreview, isSketching]);
  const wikiPopoverRef = useRef<HTMLDivElement | null>(null);

  const dismissWikiPicker = (restoreFocus = false) => {
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');
    if (restoreFocus) {
      requestAnimationFrame(() => {
        draftTextareaRef.current?.focus();
      });
    }
  };

  useEffect(() => {
    if (isPreview || isSketching) {
      setIsDraftFocused(false);
      setWikiPicker(null);
      setWikiQuery('');
      setWikiAlias('');
    }
  }, [isPreview, isSketching]);

  // Dismiss [[ link popover on click/tap outside or Escape without modifying draft text
  useEffect(() => {
    if (wikiPicker === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        wikiPopoverRef.current &&
        !wikiPopoverRef.current.contains(target) &&
        !target?.closest('[data-markdown-link-btn]')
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
          draftTextareaRef.current?.focus();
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

  // Close the Reference Drawer on Escape (bubble phase so open wikiPicker handles Escape first)
  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const syncTitleHeight = () => {
      const el = titleRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    syncTitleHeight();
    window.addEventListener('resize', syncTitleHeight);
    return () => window.removeEventListener('resize', syncTitleHeight);
  }, [draft.title]);

  const notesMap = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const activeNotes = useMemo(() => {
    const base = notes.filter((n) => n.status === 'active');
    const byType =
      typeFilter === 'all' ? base : base.filter((n) => n.type === typeFilter);
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? byType
      : byType.filter(
          (n) =>
            n.id.toLowerCase().includes(q) ||
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q))
        );
    return sortNotesForDeck(filtered, noteOrder);
  }, [notes, noteOrder, typeFilter, searchQuery]);

  const focalId =
    draft.focalNoteId ??
    notes.find((n) => n.status === 'active')?.id ??
    activeNotes[0]?.id ??
    null;

  const cluster = useMemo(() => {
    if (!focalId) return { focal: null, neighbors: [] };
    return getDirectCluster(focalId, notes);
  }, [focalId, notes]);

  useEffect(() => {
    setInspectedNodeId(null);
  }, [cluster.focal?.id]);

  const inspectedGraphEntry = useMemo(() => {
    if (!cluster.focal) return null;
    if (!inspectedNodeId || inspectedNodeId === cluster.focal.id) {
      return {
        note: cluster.focal,
        isFocal: true as const,
        relationship: null as LinkRelationship | null,
        direction: null as 'outgoing' | 'incoming' | null,
      };
    }
    const neighbor = cluster.neighbors.find((n) => n.note.id === inspectedNodeId);
    if (neighbor) {
      return {
        note: neighbor.note,
        isFocal: false as const,
        relationship: neighbor.relationship,
        direction: neighbor.direction,
      };
    }
    return {
      note: cluster.focal,
      isFocal: true as const,
      relationship: null as LinkRelationship | null,
      direction: null as 'outgoing' | 'incoming' | null,
    };
  }, [cluster, inspectedNodeId]);

  const charCount = useMemo(() => {
    const combined = `${draft.title}\n${draft.content}`;
    const visible = combined
      .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, '')
      .replace(/(\*\*|__|\*|_|==|`)/g, '');
    return visible.trim().length;
  }, [draft.title, draft.content]);
  const draftPages = useMemo(
    () => paginateMarkdownContent(draft.content, 500),
    [draft.content]
  );
  const cardCount = Math.max(1, Math.ceil(charCount / 500));

  const appendNoteToDraft = (note: Note) => {
    const snippet = formatSnippetForDraft(note);
    const sep = draft.content.trimEnd().length > 0 ? '\n' : '';
    onUpdateDraft({
      content: `${draft.content.trimEnd()}${sep}${snippet}`,
    });
    setJustInsertedId(note.id);
    window.setTimeout(() => {
      setJustInsertedId((prev) => (prev === note.id ? null : prev));
    }, 1200);
  };

  const handleInsertSketch = (sketch: NoteSketch) => {
    const nextSketches = [...(draft.sketches ?? []), sketch];
    onUpdateDraft({ sketches: nextSketches });
    setIsSketching(false);
  };

  const handleRemoveSketch = (sketchId: string) => {
    const remaining = (draft.sketches ?? []).filter((s) => s.id !== sketchId);
    onUpdateDraft({ sketches: remaining.length > 0 ? remaining : undefined });
  };

  const insertWholeClusterOutline = () => {
    if (!cluster.focal) return;
    const sections: string[] = [];
    sections.push(`## Cluster Synthesis: ${cluster.focal.title}`);
    sections.push(
      `\nAnchor slip: [[${cluster.focal.id}]]\n${cluster.focal.content.trim()}`
    );

    if (cluster.neighbors.length > 0) {
      sections.push(`\n### Connected Threads`);
      for (const item of cluster.neighbors) {
        const rel = RELATIONSHIP_META[item.relationship];
        const relText =
          item.direction === 'outgoing' ? rel.label : rel.inverseLabel;
        const firstPara = item.note.content.trim().split('\n\n')[0] ?? '';
        sections.push(
          `\n- **${relText} — ${item.note.title} ([[${item.note.id}]])**: ${firstPara}`
        );
      }
    }

    const prefix = draft.content.trimEnd()
      ? `${draft.content.trimEnd()}\n\n`
      : '';
    onUpdateDraft({
      content: `${prefix}${sections.join('\n')}\n`,
    });
    setOutlineJustInserted(true);
    window.setTimeout(() => setOutlineJustInserted(false), 1400);
  };

  const handleDragStart = (e: React.DragEvent, noteId: string) => {
    e.dataTransfer.setData('text/mentalkasten-note-id', noteId);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDropOnDraft = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const noteId = e.dataTransfer.getData('text/mentalkasten-note-id');
    if (!noteId) return;
    const note = notesMap.get(noteId);
    if (note) {
      appendNoteToDraft(note);
    }
  };

  const handleCopyMarkdown = async () => {
    const fullDoc = `# ${draft.title || 'Untitled Synthesis'}\n\n${draft.content}`;
    try {
      await navigator.clipboard.writeText(fullDoc);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted sandbox
    }
  };

  const handleDownloadMarkdown = () => {
    const fullDoc = `# ${draft.title || 'Untitled Synthesis'}\n\n${draft.content}`;
    const blob = new Blob([fullDoc], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (draft.title || 'draft')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'synthesis-draft'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const wikiCandidates = useMemo(() => {
    if (wikiPicker === null) return [];
    const q = wikiQuery.trim().toLowerCase();
    const aliasHint = wikiAlias.trim().toLowerCase();
    const matches = notes
      .filter((n) => n.status === 'active')
      .filter(
        (n) =>
          !q ||
          n.id.toLowerCase().includes(q) ||
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );

    if (!q && aliasHint) {
      matches.sort((a, b) => {
        const aHit = a.title.toLowerCase().includes(aliasHint) ? 1 : 0;
        const bHit = b.title.toLowerCase().includes(aliasHint) ? 1 : 0;
        return bHit - aHit;
      });
    }

    return matches.slice(0, 12);
  }, [notes, wikiPicker, wikiQuery, wikiAlias]);

  const handleDraftChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart;
    onUpdateDraft({ content: val });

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

  const insertDraftWikiLink = (target: Note) => {
    if (wikiPicker === null) return;
    let replaceStart = Math.max(
      0,
      Math.min(wikiPicker.start, draft.content.length)
    );
    let replaceEnd = Math.max(
      replaceStart,
      Math.min(wikiPicker.end, draft.content.length)
    );

    if (wikiPicker.mode === 'typed') {
      const textarea = draftTextareaRef.current;
      const rawCursor = textarea?.selectionStart ?? replaceEnd;
      if (draft.content.slice(replaceStart, replaceStart + 2) !== '[[') {
        const fallbackOpen = draft.content.lastIndexOf(
          '[[',
          Math.max(0, rawCursor)
        );
        if (fallbackOpen !== -1) {
          replaceStart = fallbackOpen;
          replaceEnd = Math.max(fallbackOpen + 2, rawCursor);
        }
      } else if (
        rawCursor > replaceEnd &&
        !draft.content.slice(replaceEnd, rawCursor).includes('\n') &&
        !draft.content.slice(replaceEnd, rawCursor).includes(']]')
      ) {
        replaceEnd = rawCursor;
      }
    }

    const before = draft.content.slice(0, replaceStart);
    const after = draft.content.slice(replaceEnd);
    const displayTitle = (target.title || target.id)
      .replace(/[\[\]|]/g, '')
      .trim();
    const cleanAlias = wikiAlias.replace(/[\[\]|]/g, '').trim();
    const insertion =
      cleanAlias && cleanAlias !== displayTitle
        ? `[[${displayTitle}|${cleanAlias}]]`
        : `[[${displayTitle}]]`;
    const nextContent = `${before}${insertion}${after}`;

    onUpdateDraft({ content: nextContent });
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');

    requestAnimationFrame(() => {
      if (draftTextareaRef.current) {
        const nextPos = before.length + insertion.length;
        draftTextareaRef.current.focus();
        draftTextareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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
          insertDraftWikiLink(
            wikiCandidates[wikiHighlightIdx] ?? wikiCandidates[0]
          );
        }
      }
    }
  };

  const handleDraftToolbarAction = (action: EditorToolbarAction) => {
    const textarea = draftTextareaRef.current;
    const start = textarea?.selectionStart ?? draft.content.length;
    const end = textarea?.selectionEnd ?? start;

    if (action === 'newline') {
      const nextValue = `${draft.content.slice(0, start)}\n${draft.content.slice(end)}`;
      const nextPos = start + 1;
      onUpdateDraft({ content: nextValue });
      requestAnimationFrame(() => {
        if (draftTextareaRef.current) {
          draftTextareaRef.current.focus();
          draftTextareaRef.current.setSelectionRange(nextPos, nextPos);
        }
      });
      return;
    }

    if (action === 'backspace') {
      if (start === end && start === 0) return;
      const cutStart = start === end ? start - 1 : start;
      const nextValue = `${draft.content.slice(0, cutStart)}${draft.content.slice(end)}`;
      onUpdateDraft({ content: nextValue });
      requestAnimationFrame(() => {
        if (draftTextareaRef.current) {
          draftTextareaRef.current.focus();
          draftTextareaRef.current.setSelectionRange(cutStart, cutStart);
        }
      });
      return;
    }

    if (action === 'deleteWord') {
      if (start === end && start === 0) return;
      let cutStart = start;
      if (start === end) {
        const before = draft.content.slice(0, start);
        const trimmed = before.replace(/\s+$/, '');
        const wordIdx = trimmed.search(/\S+$/);
        cutStart =
          wordIdx >= 0
            ? trimmed.lastIndexOf(' ', trimmed.length - 1) + 1
            : 0;
        cutStart = Math.max(0, Math.min(cutStart, start - 1));
      }
      const nextValue = `${draft.content.slice(0, cutStart)}${draft.content.slice(end)}`;
      onUpdateDraft({ content: nextValue });
      requestAnimationFrame(() => {
        if (draftTextareaRef.current) {
          draftTextareaRef.current.focus();
          draftTextareaRef.current.setSelectionRange(cutStart, cutStart);
        }
      });
      return;
    }

    handleDraftMarkdownFormat(action);
  };

  const handleDraftMarkdownFormat = (action: MarkdownFormatAction) => {
    const textarea = draftTextareaRef.current;
    const start = textarea?.selectionStart ?? draft.content.length;
    const end = textarea?.selectionEnd ?? start;

    if (action === 'link') {
      if (start === end) {
        const beforeStart = draft.content.slice(0, start);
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

      const rawSelected = draft.content.slice(start, end);
      if (
        end > start &&
        !rawSelected.includes('\n') &&
        rawSelected.trim().length > 0
      ) {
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

    const result = applyMarkdownFormat(draft.content, start, end, action);
    onUpdateDraft({ content: result.nextValue });
    setWikiPicker(null);
    setWikiQuery('');
    setWikiAlias('');

    requestAnimationFrame(() => {
      if (draftTextareaRef.current) {
        draftTextareaRef.current.focus();
        draftTextareaRef.current.setSelectionRange(
          result.selectionStart,
          result.selectionEnd
        );
      }
    });
  };

  return (
    <section
      className="min-h-0 flex-1 overflow-hidden w-full max-w-4xl mx-auto px-3.5 sm:px-6 pt-3 md:pt-6 pb-16 md:pb-8 flex flex-col"
      aria-label="Workbench Synthesis View"
    >
      {/* Full-Width Hero Draft Editor */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDropOnDraft}
        className={`flex-1 min-h-0 flex flex-col rounded-2xl bg-[var(--surface)] border transition-all shadow-[0_12px_40px_-12px_rgba(0,0,0,0.08)] overflow-hidden ${
          isDragOver
            ? 'border-[var(--rel-supports)] ring-4 ring-[var(--rel-supports)]/15'
            : 'border-[var(--border)]'
        }`}
      >
        {/* Draft Sheet Toolbar */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--border)]/70 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-2 bg-[var(--surface-muted)]/45 shrink-0">
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] tabular-nums">
            <span className="text-[var(--text-secondary)]">
              {saveStatus === 'saving' ? 'Saving...' : 'Autosaved'}
            </span>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <span>{charCount}/500</span>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              ·
            </span>
            <span>
              {cardCount} {cardCount === 1 ? 'card' : 'cards'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 w-full md:w-auto pt-2 mt-2 border-t border-[var(--border)]/50 md:border-0 md:pt-0 md:mt-0">
            <div className="flex items-center gap-1 md:gap-1.5">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-expanded={drawerOpen}
                aria-controls="workbench-reference-drawer"
                className={`inline-flex items-center gap-1.5 px-2.5 h-9 text-xs md:px-3 md:h-auto md:min-h-[44px] md:text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  drawerOpen
                    ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <IconStack2 className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span>Pull Notes</span>
              </button>

              <button
                type="button"
                onClick={onSaveDraftAsCard}
                disabled={!draft.title.trim() && !draft.content.trim()}
                title="Add synthesis as a new Permanent note in Slip Box"
                className="inline-flex items-center gap-1.5 px-2.5 h-9 text-xs font-semibold text-[var(--perm-accent)] md:px-3 md:h-auto md:min-h-[44px] md:text-sm md:font-medium md:text-[var(--text-secondary)] rounded-xl transition-colors cursor-pointer whitespace-nowrap hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <IconFilePlus className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span>Add to Box</span>
              </button>
            </div>

            <div className="flex items-center gap-0.5 md:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsPreview(false);
                  setIsSketching((v) => !v);
                }}
                aria-pressed={isSketching}
                aria-label="Draw a sketch or diagram"
                title="Draw a sketch or diagram"
                className={`inline-flex items-center justify-center gap-1.5 w-9 h-9 md:w-auto md:h-auto md:px-3.5 md:min-h-[44px] md:min-w-[44px] text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  isSketching
                    ? 'theme-cta'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <IconBrush className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span className="hidden md:inline">Sketch</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSketching(false);
                  setIsPreview((v) => !v);
                }}
                aria-label={isPreview ? 'Edit' : 'Preview'}
                title={isPreview ? 'Edit' : 'Preview'}
                className="inline-flex items-center justify-center gap-1.5 w-9 h-9 md:w-auto md:h-auto md:px-3 md:min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                {isPreview ? (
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

              {confirmClear ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateDraft({ title: '', content: '', sketches: undefined });
                      setIsSketching(false);
                      setConfirmClear(false);
                    }}
                    className="px-2.5 h-9 md:px-3.5 md:h-auto md:min-h-[44px] text-xs md:text-sm font-medium text-white rounded-full cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: 'var(--danger-fg)' }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    aria-label="Cancel clear draft"
                    className="w-9 h-9 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer"
                  >
                    <IconX className="w-4 h-4" stroke={1.75} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="w-9 h-9 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-xl transition-colors cursor-pointer"
                  title="Clear draft"
                  aria-label="Clear draft"
                >
                  <IconEraser className="w-4 h-4" stroke={1.75} />
                </button>
              )}
            </div>
          </div>
        </div>

        {isDragOver && (
          <div
            className="px-6 py-2.5 border-b text-xs font-medium shrink-0"
            style={{
              backgroundColor: 'var(--surface-muted)',
              borderColor: 'var(--border)',
              color: 'var(--rel-supports)',
            }}
          >
            Drop card here to append its snippet and [[ID]] citation.
          </div>
        )}

        {/* Generous Manuscript Paper Interior */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-5 sm:px-10 py-6 sm:py-8 pb-24 md:pb-10">
          {!isSketching && (
            <textarea
              ref={titleRef}
              rows={1}
              value={draft.title}
              onChange={(e) => {
                onUpdateDraft({ title: e.target.value });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Essay, talk, or synthesis title..."
              className="w-full shrink-0 [field-sizing:content] resize-none overflow-hidden bg-transparent font-serif text-xl sm:text-[30px] font-medium tracking-tight leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/60 focus:outline-none py-1 pb-4 mb-6 border-b border-[var(--border)]/70"
            />
          )}

          {isSketching ? (
            <div className="flex-1 min-h-[220px] md:min-h-[340px] flex flex-col">
              <SketchCanvas
                onInsertSketch={handleInsertSketch}
                onCancel={() => setIsSketching(false)}
              />
            </div>
          ) : isPreview ? (
            <div className="flex-1 flex flex-col">
              <div className="max-w-[68ch]">
                {draftPages.length <= 1 ? (
                  <MarkdownView
                    content={draft.content}
                    notesMap={notesMap}
                    onNavigateNote={onInspectNoteInSlipBox}
                  />
                ) : (
                  draftPages.map((chunk, idx) => (
                    <React.Fragment key={idx}>
                      <MarkdownView
                        content={chunk}
                        notesMap={notesMap}
                        onNavigateNote={onInspectNoteInSlipBox}
                      />
                      {idx < draftPages.length - 1 && (
                        <div
                          aria-live="polite"
                          className="my-3 flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-[var(--text-muted)] print:hidden"
                        >
                          <span className="flex-1 border-t border-dashed border-[var(--border-strong)]" />
                          <span>
                            Continues on Card {idx + 2} ({idx + 2}/{draftPages.length})
                          </span>
                          <span className="flex-1 border-t border-dashed border-[var(--border-strong)]" />
                        </div>
                      )}
                    </React.Fragment>
                  ))
                )}
              </div>
              {draft.sketches && draft.sketches.length > 0 && (
                <div className="mt-6 pt-5 border-t border-[var(--border)]/60">
                  <SketchGallery
                    sketches={draft.sketches}
                    noteTitle={draft.title.trim() || 'Workbench Draft'}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="relative flex-1 flex flex-col min-h-[420px]">
              <MarkdownEditorToolbar
                onAction={handleDraftToolbarAction}
                className="mb-3.5"
              />
              <textarea
                ref={draftTextareaRef}
                value={draft.content}
                onChange={handleDraftChange}
                onKeyDown={handleDraftKeyDown}
                onFocus={() => setIsDraftFocused(true)}
                onBlur={() => setIsDraftFocused(false)}
                placeholder="Write in Markdown (or use Apple Pencil Scribble)... Open Pull Notes to insert cards, or type [[ to link a note."
                className="w-full min-h-[260px] bg-transparent resize-none overflow-hidden text-base sm:text-[17px] leading-relaxed text-[var(--text-primary)]/90 placeholder:text-[var(--text-muted)] focus:outline-none"
              />

              {/* [[ Wikilink Autocomplete Popover */}
              {wikiPicker !== null && (
                <WikiLinkPopover
                  mode={wikiPicker.mode}
                  query={wikiQuery}
                  alias={wikiAlias}
                  candidates={wikiCandidates}
                  highlightIdx={wikiHighlightIdx}
                  onQueryChange={setWikiQuery}
                  onAliasChange={setWikiAlias}
                  onSelectNote={insertDraftWikiLink}
                  onHighlightChange={setWikiHighlightIdx}
                  onDismiss={() => dismissWikiPicker(true)}
                  popoverRef={wikiPopoverRef}
                  idPrefix="workbench-draft"
                />
              )}
            </div>
          )}
        </div>

        {/* Attached Transparent Sketches beneath Body Editor */}
        {!isPreview && !isSketching && draft.sketches && draft.sketches.length > 0 && (
          <div className="px-5 sm:px-10 pb-6 pt-4 border-t border-[var(--border)]/60">
            <SketchGallery
              sketches={draft.sketches}
              noteTitle={draft.title.trim() || 'Workbench Draft'}
              editable
              onRemoveSketch={handleRemoveSketch}
            />
          </div>
        )}
      </div>

      {/* Toggleable Slide-Over Reference Drawer */}
      {drawerOpen && (
        <>
          {/* Mobile backdrop for full-height sheet dismissal */}
          <div
            className="sm:hidden fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />

          <aside
            id="workbench-reference-drawer"
            role="dialog"
            aria-label="Linked Notes Drawer"
            className="fixed inset-0 sm:inset-auto sm:top-16 sm:right-0 sm:bottom-0 z-50 w-full sm:w-[400px] lg:w-[420px] bg-[var(--surface)] sm:border-l border-[var(--border)] shadow-2xl flex flex-col"
          >
            {/* Drawer Header */}
            <div className="px-4 sm:px-5 py-3 border-b border-[var(--border)]/70 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <IconStack2
                  className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                  stroke={1.75}
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-[var(--text-primary)] truncate">
                  Linked Notes
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close reference drawer"
                className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
              >
                <IconX className="w-5 h-5" stroke={1.75} />
              </button>
            </div>

            {/* Single Segmented Tab Switcher (Cluster | All Notes) */}
            <div className="px-4 sm:px-5 py-3 border-b border-[var(--border)]/70 shrink-0 bg-[var(--canvas)]/45">
              <div
                className="grid grid-cols-2 p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]/80"
                role="tablist"
                aria-label="Reference drawer tabs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === 'cluster'}
                  onClick={() => setDrawerTab('cluster')}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] text-sm font-medium rounded-full transition-all cursor-pointer ${
                    drawerTab === 'cluster'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <IconGitBranch className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Cluster</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={drawerTab === 'all'}
                  onClick={() => setDrawerTab('all')}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] text-sm font-medium rounded-full transition-all cursor-pointer ${
                    drawerTab === 'all'
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <IconSearch className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>All Notes</span>
                </button>
              </div>
            </div>

            {/* TAB 1: Cluster */}
            {drawerTab === 'cluster' ? (
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll p-4 sm:p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
                {cluster.focal ? (
                  <>
                    {/* Insert Outline CTA Bar */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        {cluster.neighbors.length === 0
                          ? '1 card in focus'
                          : `${cluster.neighbors.length + 1} notes in cluster`}
                      </span>
                      <button
                        type="button"
                        onClick={insertWholeClusterOutline}
                        className="inline-flex items-center gap-1.5 px-4 min-h-[40px] md:min-h-[44px] text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {outlineJustInserted ? (
                          <>
                            <IconCheck className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                            <span>Outline Added</span>
                          </>
                        ) : (
                          <>
                            <IconStack2 className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                            <span>Insert Outline</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Interactive Mini Cluster Hub SVG + Touch-Friendly Node Preview Strip */}
                    <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] overflow-hidden">
                      <div className="p-2">
                        <svg
                          viewBox="0 0 380 128"
                          className="w-full h-[118px] select-none"
                          role="img"
                          aria-label={`Linked cluster centered on ${cluster.focal.id}`}
                        >
                          {cluster.neighbors.slice(0, 6).map((n, idx, arr) => {
                            const angle =
                              arr.length === 1
                                ? 0
                                : -Math.PI * 0.42 +
                                  (idx / (arr.length - 1)) * (Math.PI * 0.84);
                            const targetX =
                              190 + Math.cos(angle) * 128 * (idx % 2 === 0 ? 1 : -1);
                            const targetY = 64 + Math.sin(angle) * 44;
                            const strokeColor =
                              RELATIONSHIP_META[n.relationship].colorVar;
                            const isHighlighted = inspectedNodeId === n.note.id;
                            return (
                              <line
                                key={`edge-${n.note.id}`}
                                x1={190}
                                y1={64}
                                x2={targetX}
                                y2={targetY}
                                stroke={strokeColor}
                                strokeWidth={isHighlighted ? 2 : 1.35}
                                strokeDasharray={
                                  n.relationship === 'disagrees' ? '4 3' : undefined
                                }
                                opacity={isHighlighted ? 0.95 : 0.68}
                              />
                            );
                          })}

                          {cluster.neighbors.slice(0, 6).map((n, idx, arr) => {
                            const angle =
                              arr.length === 1
                                ? 0
                                : -Math.PI * 0.42 +
                                  (idx / (arr.length - 1)) * (Math.PI * 0.84);
                            const targetX =
                              190 + Math.cos(angle) * 128 * (idx % 2 === 0 ? 1 : -1);
                            const targetY = 64 + Math.sin(angle) * 44;
                            const isHighlighted = inspectedNodeId === n.note.id;
                            const fullTooltip = `${n.note.id} — ${
                              n.note.title || 'Untitled note'
                            }`;
                            return (
                              <g
                                key={`node-${n.note.id}`}
                                role="button"
                                tabIndex={0}
                                aria-label={fullTooltip}
                                className="cursor-pointer focus:outline-none"
                                onMouseEnter={() => setInspectedNodeId(n.note.id)}
                                onMouseLeave={() =>
                                  setInspectedNodeId((prev) =>
                                    prev === n.note.id ? null : prev
                                  )
                                }
                                onFocus={() => setInspectedNodeId(n.note.id)}
                                onBlur={() =>
                                  setInspectedNodeId((prev) =>
                                    prev === n.note.id ? null : prev
                                  )
                                }
                                onClick={() => {
                                  setInspectedNodeId(n.note.id);
                                  onUpdateDraft({ focalNoteId: n.note.id });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setInspectedNodeId(n.note.id);
                                    onUpdateDraft({ focalNoteId: n.note.id });
                                  }
                                }}
                              >
                                <title>{fullTooltip}</title>
                                <rect
                                  x={targetX - 38}
                                  y={targetY - 12}
                                  width={76}
                                  height={24}
                                  rx={12}
                                  fill="var(--surface)"
                                  stroke={
                                    isHighlighted
                                      ? 'var(--text-primary)'
                                      : 'var(--border)'
                                  }
                                  strokeWidth={isHighlighted ? 1.6 : 1.2}
                                />
                                <foreignObject
                                  x={targetX - 33}
                                  y={targetY - 7}
                                  width={14}
                                  height={14}
                                >
                                  <div className="w-full h-full flex items-center justify-center">
                                    <NoteTypeIcon
                                      type={n.note.type}
                                      className="w-3 h-3"
                                    />
                                  </div>
                                </foreignObject>
                                <text
                                  x={targetX + 5}
                                  y={targetY + 3.5}
                                  textAnchor="middle"
                                  fill="var(--text-primary)"
                                  className="text-[9.5px] font-mono font-medium"
                                >
                                  {n.note.id.length > 7
                                    ? `${n.note.id.slice(0, 6)}…`
                                    : n.note.id}
                                </text>
                              </g>
                            );
                          })}

                          {(() => {
                            const focalTooltip = `${cluster.focal.id} — ${
                              cluster.focal.title || 'Untitled note'
                            }`;
                            return (
                              <g
                                role="button"
                                tabIndex={0}
                                aria-label={focalTooltip}
                                className="cursor-pointer focus:outline-none"
                                onMouseEnter={() =>
                                  setInspectedNodeId(cluster.focal!.id)
                                }
                                onMouseLeave={() =>
                                  setInspectedNodeId((prev) =>
                                    prev === cluster.focal!.id ? null : prev
                                  )
                                }
                                onFocus={() =>
                                  setInspectedNodeId(cluster.focal!.id)
                                }
                                onBlur={() =>
                                  setInspectedNodeId((prev) =>
                                    prev === cluster.focal!.id ? null : prev
                                  )
                                }
                                onClick={() =>
                                  setInspectedNodeId(cluster.focal!.id)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setInspectedNodeId(cluster.focal!.id);
                                  }
                                }}
                              >
                                <title>{focalTooltip}</title>
                                <rect
                                  x={146}
                                  y={48}
                                  width={88}
                                  height={32}
                                  rx={16}
                                  fill="var(--cta-bg)"
                                />
                                <text
                                  x={190}
                                  y={67.5}
                                  textAnchor="middle"
                                  fill="var(--cta-text)"
                                  className="text-[10.5px] font-mono font-medium"
                                >
                                  {cluster.focal.id.length > 10
                                    ? `${cluster.focal.id.slice(0, 8)}…`
                                    : cluster.focal.id}
                                </text>
                              </g>
                            );
                          })()}
                        </svg>
                      </div>

                      {/* Touch-Friendly Full ID & Note Title Preview Strip */}
                      {inspectedGraphEntry && (
                        <div
                          className="px-3 py-2 border-t border-[var(--border)]/70 bg-[var(--surface)]/80 flex items-start gap-2 text-xs min-h-[38px]"
                          aria-live="polite"
                        >
                          <NoteTypeIcon
                            type={inspectedGraphEntry.note.type}
                            className="w-3.5 h-3.5 mt-0.5"
                          />
                          <div className="min-w-0 flex-1 leading-snug">
                            <span className="font-mono tabular-nums text-[11.5px] text-[var(--text-secondary)]">
                              {inspectedGraphEntry.note.id}
                            </span>
                            <span
                              className="mx-1.5 text-[var(--text-muted)]"
                              aria-hidden="true"
                            >
                              —
                            </span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {inspectedGraphEntry.note.title || 'Untitled note'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Focal Card */}
                    <div
                      draggable
                      onDragStart={(e) => handleDragStart(e, cluster.focal!.id)}
                      className="rounded-xl bg-[var(--canvas)]/60 border border-[var(--border)] p-4 shadow-2xs cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                            <IconGripVertical
                              className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 hidden sm:block"
                              stroke={1.75}
                              aria-hidden="true"
                            />
                            <NoteTypeIcon
                              type={cluster.focal.type}
                              className="w-3.5 h-3.5"
                            />
                            <span className="font-mono tabular-nums bg-[var(--surface-muted)] text-[var(--text-secondary)] px-1.5 py-0.5 rounded">
                              {cluster.focal.id}
                            </span>
                            <span>Focal card</span>
                          </div>
                          <h3 className="text-[15px] font-semibold text-[var(--text-primary)] mt-1.5 leading-snug line-clamp-2">
                            {cluster.focal.title}
                          </h3>
                        </div>

                        <button
                          type="button"
                          onClick={() => appendNoteToDraft(cluster.focal!)}
                          className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {justInsertedId === cluster.focal.id ? (
                            <>
                              <IconCheck
                                className="w-4 h-4"
                                stroke={1.75}
                                style={{ color: 'var(--rel-supports)' }}
                                aria-hidden="true"
                              />
                              <span style={{ color: 'var(--rel-supports)' }}>
                                Added
                              </span>
                            </>
                          ) : (
                            <>
                              <IconPlus
                                className="w-4 h-4"
                                stroke={1.75}
                                aria-hidden="true"
                              />
                              <span>Insert</span>
                            </>
                          )}
                        </button>
                      </div>
                      {cluster.focal.content.trim() && (
                        <p className="text-sm text-[var(--text-secondary)] mt-2 line-clamp-2 leading-relaxed">
                          {cluster.focal.content}
                        </p>
                      )}
                    </div>

                    {/* Linked Neighbors */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>Linked neighbors ({cluster.neighbors.length})</span>
                        <span className="hidden sm:inline">Drag or tap Insert</span>
                      </div>

                      {cluster.neighbors.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center space-y-2">
                          <p className="text-sm text-[var(--text-muted)]">
                            No direct links on this card yet.
                          </p>
                          <button
                            type="button"
                            onClick={() => setDrawerTab('all')}
                            className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] hover:bg-[var(--border)]/70 rounded-full transition-colors cursor-pointer"
                          >
                            Browse All Notes
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {cluster.neighbors.map(
                            ({ note, relationship, direction }) => {
                              const relMeta = RELATIONSHIP_META[relationship];
                              const RelIcon = RELATIONSHIP_ICON[relationship];
                              const inserted = justInsertedId === note.id;
                              return (
                                <div
                                  key={`${note.id}-${direction}`}
                                  draggable
                                  onDragStart={(e) => handleDragStart(e, note.id)}
                                  className="rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-muted)]/45 border border-[var(--border)] p-3 cursor-grab active:cursor-grabbing transition-colors space-y-2"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                                      <IconGripVertical
                                        className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 hidden sm:block"
                                        stroke={1.75}
                                        aria-hidden="true"
                                      />
                                      <RelIcon
                                        className="w-3.5 h-3.5 shrink-0"
                                        stroke={1.75}
                                        style={{ color: relMeta.colorVar }}
                                        aria-hidden="true"
                                      />
                                      <span
                                        className="font-medium truncate"
                                        style={{ color: relMeta.colorVar }}
                                      >
                                        {direction === 'outgoing'
                                          ? relMeta.label
                                          : relMeta.inverseLabel}
                                      </span>
                                    </div>
                                    <span className="font-mono tabular-nums text-xs bg-[var(--surface-muted)] text-[var(--text-secondary)] px-1.5 py-0.5 rounded shrink-0">
                                      {note.id}
                                    </span>
                                  </div>

                                  <div className="text-sm font-medium text-[var(--text-primary)] leading-snug line-clamp-2">
                                    {note.title}
                                  </div>

                                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdateDraft({ focalNoteId: note.id })
                                      }
                                      className="px-3 min-h-[44px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer"
                                      title="Focus this note's cluster"
                                    >
                                      Focus
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => appendNoteToDraft(note)}
                                      className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface-muted)]/70 hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-full transition-colors cursor-pointer"
                                    >
                                      {inserted ? (
                                        <IconCheck
                                          className="w-3.5 h-3.5"
                                          stroke={1.75}
                                          style={{ color: 'var(--rel-supports)' }}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <IconPlus
                                          className="w-3.5 h-3.5"
                                          stroke={1.75}
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span
                                        style={
                                          inserted
                                            ? { color: 'var(--rel-supports)' }
                                            : undefined
                                        }
                                      >
                                        {inserted ? 'Added' : 'Insert'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              );
                            }
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-sm text-[var(--text-muted)]">
                      Select any note from All Notes to inspect its cluster.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDrawerTab('all')}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[44px] text-sm font-medium theme-cta rounded-full cursor-pointer"
                    >
                      Open All Notes
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* TAB 2: All Notes */
              <div className="flex-1 min-h-0 flex flex-col">
                {/* Search & Note Type Filter Pills */}
                <div className="p-4 border-b border-[var(--border)]/70 space-y-2.5 shrink-0">
                  <div className="relative flex items-center">
                    <IconSearch
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none"
                      stroke={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search notes by title, ID, or tag..."
                      aria-label="Search notes"
                      className="w-full pl-10 pr-10 min-h-[44px] text-sm bg-[var(--surface-muted)]/60 border border-[var(--border)] rounded-xl text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-1.5 w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                      >
                        <IconX className="w-4 h-4" stroke={1.75} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      ['all', 'permanent', 'literature', 'fleeting'] as const
                    ).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTypeFilter(t)}
                        className={`inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          typeFilter === t
                            ? 'theme-cta'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                        }`}
                      >
                        {t !== 'all' && (
                          <NoteTypeIcon
                            type={t}
                            className="w-3.5 h-3.5"
                            inheritColor={typeFilter === t}
                          />
                        )}
                        <span>
                          {t === 'all' ? 'All' : NOTE_TYPE_META[t].shortLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Scrollable Notes List */}
                <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll divide-y divide-[var(--border)]/60 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                  {activeNotes.length === 0 ? (
                    <li className="px-5 py-10 text-center text-sm text-[var(--text-muted)]">
                      No matching notes found.
                    </li>
                  ) : (
                    activeNotes.map((n) => {
                      const isFocused = n.id === focalId;
                      const inserted = justInsertedId === n.id;
                      return (
                        <li
                          key={n.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, n.id)}
                          className={`px-4 py-3 flex items-start justify-between gap-2.5 transition-colors ${
                            isFocused
                              ? 'bg-[var(--surface-muted)]/75'
                              : 'hover:bg-[var(--surface-muted)]/40'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateDraft({ focalNoteId: n.id });
                              setDrawerTab('cluster');
                            }}
                            className="flex flex-col gap-1 text-left min-w-0 flex-1 cursor-pointer py-0.5"
                            title="Inspect this note's cluster"
                          >
                            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                              <NoteTypeIcon type={n.type} className="w-3.5 h-3.5" />
                              <span className="font-mono tabular-nums bg-[var(--surface-muted)] text-[var(--text-secondary)] px-1.5 py-0.5 rounded shrink-0">
                                {n.id}
                              </span>
                              {isFocused && (
                                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                  · Focal
                                </span>
                              )}
                            </div>
                            <span className="text-sm font-medium text-[var(--text-primary)] leading-snug line-clamp-2">
                              {n.title}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => appendNoteToDraft(n)}
                            className="inline-flex items-center gap-1 px-3.5 min-h-[44px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                            title="Insert snippet into draft"
                          >
                            {inserted ? (
                              <>
                                <IconCheck
                                  className="w-3.5 h-3.5"
                                  stroke={1.75}
                                  style={{ color: 'var(--rel-supports)' }}
                                  aria-hidden="true"
                                />
                                <span style={{ color: 'var(--rel-supports)' }}>
                                  Added
                                </span>
                              </>
                            ) : (
                              <span>+ Insert</span>
                            )}
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            )}
          </aside>
        </>
      )}
    </section>
  );
};
