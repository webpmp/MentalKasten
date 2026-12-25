import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  IconCheck,
  IconChevronDown,
  IconPlus,
  IconRotate,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { sortNotesForDeck } from '../lib/zettel';
import { LinkRelationship, Note, NoteType, PrintOptions } from '../types/note';
import { NoteCardEditor } from './NoteCardEditor';
import { NoteTypeIcon } from './NoteTypeIcon';
import { RolodexScrubber } from './RolodexScrubber';
import { TagsConnectionsSheet } from './TagsConnectionsSheet';

interface RolodexViewProps {
  notes: Note[];
  noteOrder: string[];
  selectedNoteId: string | null;
  rolodexFilter: 'all' | NoteType;
  searchQuery: string;
  showMobileSearch: boolean;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  hasOpenModal?: boolean;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: 'all' | NoteType) => void;
  onSelectNote: (id: string) => void;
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
}

const FILTER_OPTIONS: Array<{ value: 'all' | NoteType; label: string }> = [
  { value: 'all', label: 'All Active' },
  { value: 'fleeting', label: 'Fleeting' },
  { value: 'literature', label: 'Literature' },
  { value: 'permanent', label: 'Permanent' },
];

type SearchScope = 'all' | 'tags' | 'titles' | 'content';

const SEARCH_SCOPE_OPTIONS: Array<{
  value: SearchScope;
  label: string;
  placeholder: string;
}> = [
  { value: 'all', label: 'All', placeholder: 'Search notes or #tags...' },
  { value: 'tags', label: 'Tags', placeholder: 'Search #tags...' },
  { value: 'titles', label: 'Titles', placeholder: 'Search titles...' },
  { value: 'content', label: 'Content', placeholder: 'Search content...' },
];

const STAGE_PERSPECTIVE = 1400;

const WHEEL_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 28,
  mass: 0.9,
};

interface WheelPose {
  y: number;
  z: number;
  rotateX: number;
  scale: number;
  opacity: number;
  zIndex: number;
  boxShadow: string;
}

/**
 * Computes exact 3D cylindrical wheel poses around `transform-origin: center center`
 * with perspective compensation so 2–3 cards cleanly peek above and 2–3 cards cleanly
 * peek below regardless of the active card's dynamic height.
 */
function getWheelPose(
  offset: number,
  cardHeight: number,
  isMobile: boolean,
  liveDragY = 0
): WheelPose {
  const abs = Math.abs(offset);
  const sign = offset < 0 ? -1 : 1;

  if (abs === 0) {
    // Subtle live vertical tilt & edge shadow shift while dragging/crossing center plane
    const dragTilt = Math.max(-6, Math.min(6, -liveDragY * 0.14));
    const shadowY = 18 + Math.round(liveDragY * 0.25);
    return {
      y: liveDragY,
      z: 0,
      rotateX: dragTilt,
      scale: 1,
      opacity: 1,
      zIndex: 40,
      boxShadow: `0 ${shadowY}px 44px -14px rgba(0, 0, 0, 0.14), 0 2px 8px -2px rgba(0, 0, 0, 0.06)`,
    };
  }

  // Exact cylindrical arc angles, depth, scale, and visible peek distances
  const zTable = [0, -90, -180, -260, -330];
  const angleTable = [0, 14, 28, 40, 50];
  const scaleTable = [1, 0.94, 0.88, 0.82, 0.76];
  const opacityTable = [1, 0.94, 0.78, 0.58, 0];

  // Visible exposed strip distances from the active card edge (matching -58/-108/-148 feel)
  const peekTable = isMobile ? [0, 48, 88, 122, 144] : [0, 58, 108, 148, 174];

  const clamped = Math.min(abs, 4);
  const z = zTable[clamped];
  const angleDeg = angleTable[clamped];
  // Cards above tilt backward (+rotateX); cards below tilt forward (-rotateX)
  const rotateX = offset < 0 ? angleDeg : -angleDeg;
  const scale = scaleTable[clamped];
  const opacity = opacityTable[clamped];
  const desiredPeek = peekTable[clamped];

  // Solve perspective projection so the exposed outer edge always lands at h + desiredPeek
  const h = Math.max(160, cardHeight / 2);
  const rad = (angleDeg * Math.PI) / 180;
  const hs = h * scale;
  const edgeZ = z - hs * Math.sin(rad);
  const perspectiveFactor = (STAGE_PERSPECTIVE - edgeZ) / STAGE_PERSPECTIVE;
  const yMag = (h + desiredPeek) * perspectiveFactor - hs * Math.cos(rad);
  const y = sign * Math.max(desiredPeek, yMag) + liveDragY * Math.max(0.2, 1 - abs * 0.25);

  const zIndex = 40 - abs * 8 + (offset < 0 ? 1 : 0);

  // Directional edge shadow emphasizes cards curving behind vs below the active center plane
  const shadowOffsetY = offset < 0 ? 12 + abs * 4 : -(8 + abs * 3);
  const boxShadow =
    offset < 0
      ? `0 ${shadowOffsetY}px 28px -10px rgba(0, 0, 0, ${0.1 + abs * 0.02})`
      : `0 ${shadowOffsetY}px 28px -10px rgba(0, 0, 0, ${0.09 + abs * 0.02}), 0 10px 24px -12px rgba(0, 0, 0, 0.08)`;

  return {
    y,
    z,
    rotateX,
    scale,
    opacity,
    zIndex,
    boxShadow,
  };
}

export const RolodexView: React.FC<RolodexViewProps> = ({
  notes,
  noteOrder,
  selectedNoteId,
  rolodexFilter,
  searchQuery,
  showMobileSearch,
  searchInputRef,
  hasOpenModal = false,
  onSearchChange,
  onFilterChange,
  onSelectNote,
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
}) => {
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [activeCardHeight, setActiveCardHeight] = useState<number>(480);
  const [flipDirection, setFlipDirection] = useState<1 | -1>(1);
  const [liveDragY, setLiveDragY] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [isMetadataSheetOpen, setIsMetadataSheetOpen] = useState<boolean>(false);
  const [isCardEditing, setIsCardEditing] = useState<boolean>(false);
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [scopeMenuOpen, setScopeMenuOpen] = useState<boolean>(false);
  const scopeMenuRef = useRef<HTMLDivElement | null>(null);
  const [isSearchHighlighted, setIsSearchHighlighted] = useState<boolean>(false);
  const searchPulseTimerRef = useRef<number | null>(null);
  const [filterMenuOpen, setFilterMenuOpen] = useState<boolean>(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [filterMenuOpen]);

  const triggerSearchPulse = useCallback(() => {
    if (searchPulseTimerRef.current !== null) {
      window.clearTimeout(searchPulseTimerRef.current);
      searchPulseTimerRef.current = null;
    }
    setIsSearchHighlighted(true);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      searchPulseTimerRef.current = window.setTimeout(() => {
        setIsSearchHighlighted(false);
        searchPulseTimerRef.current = null;
      }, 750);
    } else {
      searchPulseTimerRef.current = window.setTimeout(() => {
        setIsSearchHighlighted(false);
        searchPulseTimerRef.current = null;
      }, 300);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (searchPulseTimerRef.current !== null) {
        window.clearTimeout(searchPulseTimerRef.current);
      }
    };
  }, []);

  const isTagFilterActive = searchScope === 'tags' && Boolean(searchQuery.trim());

  useEffect(() => {
    if (!scopeMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(e.target as Node)) {
        setScopeMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScopeMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [scopeMenuOpen]);

  const isWheelLocked = isMetadataSheetOpen || hasOpenModal;

  const wheelLockRef = useRef<number>(0);
  const activeCardWrapperRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
  } | null>(null);
  const prevIndexRef = useRef<number>(0);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const deck = useMemo(() => {
    const active = notes.filter((n) => n.status === 'active');
    const byType =
      rolodexFilter === 'all'
        ? active
        : active.filter((n) => n.type === rolodexFilter);
    const tokens = searchQuery
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/^#+/, '').toLowerCase())
      .filter(Boolean);
    const filtered =
      tokens.length === 0
        ? byType
        : byType.filter((n) => {
            const idStr = String(n.id ?? '').toLowerCase();
            const titleStr = String(n.title ?? '').toLowerCase();
            const contentStr = String(n.content ?? '').toLowerCase();
            const tagsList = (n.tags ?? []).map((t) => String(t).toLowerCase());

            return tokens.every((tok) => {
              if (searchScope === 'tags') {
                return tagsList.some((tag) => tag.includes(tok));
              }
              if (searchScope === 'titles') {
                return titleStr.includes(tok);
              }
              if (searchScope === 'content') {
                return contentStr.includes(tok);
              }
              return (
                idStr.includes(tok) ||
                titleStr.includes(tok) ||
                contentStr.includes(tok) ||
                tagsList.some((tag) => tag.includes(tok))
              );
            });
          });
    return sortNotesForDeck(filtered, noteOrder);
  }, [notes, noteOrder, rolodexFilter, searchQuery, searchScope]);

  const activeIndex = useMemo(() => {
    if (deck.length === 0) return -1;
    const found = deck.findIndex((n) => n.id === selectedNoteId);
    return found >= 0 ? found : 0;
  }, [deck, selectedNoteId]);

  const activeNote = activeIndex >= 0 ? deck[activeIndex] : null;

  useEffect(() => {
    if (activeNote && activeNote.id !== selectedNoteId) {
      onSelectNote(activeNote.id);
    }
  }, [activeNote, selectedNoteId, onSelectNote]);

  // Measure active card height so cylindrical peeking cards stay perfectly exposed at any height
  useEffect(() => {
    const el = activeCardWrapperRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      if (h > 120) setActiveCardHeight(h);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeNote?.id]);

  // Track spin direction whenever activeIndex changes, and clamp ref when deck shrinks
  useEffect(() => {
    if (deck.length === 0) {
      prevIndexRef.current = 0;
      return;
    }
    if (deck.length <= 1 || activeIndex < 0) {
      prevIndexRef.current = Math.max(0, Math.min(activeIndex, deck.length - 1));
      return;
    }
    const prev = Math.max(0, Math.min(prevIndexRef.current, deck.length - 1));
    if (prev !== activeIndex) {
      const forwardDist = (activeIndex - prev + deck.length) % deck.length;
      const backwardDist = (prev - activeIndex + deck.length) % deck.length;
      setFlipDirection(forwardDist <= backwardDist ? 1 : -1);
      prevIndexRef.current = activeIndex;
    }
  }, [activeIndex, deck.length]);

  const stepDeck = useCallback(
    (delta: number) => {
      if (deck.length <= 1 || activeIndex < 0) return;
      setFlipDirection(delta >= 0 ? 1 : -1);
      const nextIdx = (activeIndex + delta + deck.length) % deck.length;
      onSelectNote(deck[nextIdx].id);
    },
    [deck, activeIndex, onSelectNote]
  );

  const jumpToIndex = useCallback(
    (nextIdx: number) => {
      if (deck.length === 0) return;
      const clamped = Math.max(0, Math.min(deck.length - 1, nextIdx));
      if (clamped !== activeIndex) {
        setFlipDirection(clamped > activeIndex ? 1 : -1);
        onSelectNote(deck[clamped].id);
      }
    },
    [deck, activeIndex, onSelectNote]
  );

  // Close metadata sheet if active note disappears; reset any live drag when wheel locks
  useEffect(() => {
    if (!activeNote) {
      setIsMetadataSheetOpen(false);
    }
  }, [activeNote]);

  useEffect(() => {
    if (isWheelLocked) {
      swipeRef.current = null;
      setLiveDragY(0);
    }
  }, [isWheelLocked]);

  // Keyboard shortcuts: ArrowUp / ArrowDown rotate the vertical wheel (disabled while any modal/sheet is open)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isWheelLocked) return;
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepDeck(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepDeck(-1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stepDeck, isWheelLocked]);

  // Mouse wheel / trackpad vertical scroll spins the wheel (disabled inside scrollable overflowing areas or when sheet/modal is open)
  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isWheelLocked) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('textarea, select, canvas, [role="dialog"]')) return;
    const scrollable = target?.closest('.paper-scroll') as HTMLElement | null;
    if (scrollable && scrollable.scrollHeight > scrollable.clientHeight + 1) return;

    const now = Date.now();
    if (now - wheelLockRef.current < 190) return;
    if (Math.abs(e.deltaY) < 12) return;

    wheelLockRef.current = now;
    stepDeck(e.deltaY > 0 ? 1 : -1);
  };

  // Vertical touch / pointer swipe on the stage (disabled while sheet/modal is open or inside overflowing scrollable regions)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isWheelLocked || deck.length <= 1) return;
    // Only capture touch/pen drags on the wheel (don't hijack desktop mouse text selection)
    if (e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'canvas, textarea, input, select, button, [data-scrubber], [role="dialog"]'
      )
    ) {
      return;
    }
    const scrollable = target?.closest('.paper-scroll') as HTMLElement | null;
    if (scrollable && scrollable.scrollHeight > scrollable.clientHeight + 1) {
      return;
    }
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      active: true,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isWheelLocked) return;
    const swipe = swipeRef.current;
    if (!swipe || !swipe.active || swipe.pointerId !== e.pointerId) return;

    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;

    // Cancel if clearly horizontal gesture
    if (Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 16) {
      swipe.active = false;
      setLiveDragY(0);
      return;
    }

    if (Math.abs(dy) > 8) {
      // Gentle physical rubber-band resistance while flicking vertically
      const damped = Math.sign(dy) * Math.min(28, Math.abs(dy) * 0.32);
      setLiveDragY(damped);
    }
  };

  const finishStageSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    swipeRef.current = null;
    setLiveDragY(0);

    if (isWheelLocked || !swipe || !swipe.active || swipe.pointerId !== e.pointerId) return;

    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;
    const elapsed = Math.max(1, performance.now() - swipe.startTime);
    const velocityY = Math.abs(dy) / elapsed; // px/ms

    const isVertical = Math.abs(dy) > Math.abs(dx) * 1.2;
    const passedDistance = Math.abs(dy) >= 44;
    const passedFlick = Math.abs(dy) >= 24 && velocityY >= 0.38;

    if (isVertical && (passedDistance || passedFlick)) {
      // Swiping up pulls next card up into focus; swiping down pulls previous card down
      stepDeck(dy < 0 ? 1 : -1);
    }
  };

  // Show 3 cards on phones (1 above + active + 1 below); 7 cards on tablet/desktop (3 above + active + 3 below)
  const visibleCards = useMemo(() => {
    if (deck.length === 0 || activeIndex < 0) return [];
    const results: Array<{ note: Note; offset: number; deckIdx: number }> = [];
    const maxUpper = isMobileViewport ? 1 : 3;
    const maxLower = isMobileViewport ? 1 : 3;
    const seen = new Set<string>();

    const activeItem = deck[activeIndex];
    if (!activeItem) return [];
    seen.add(activeItem.id);

    const upperCandidates: Array<{ note: Note; offset: number; deckIdx: number }> = [];
    const lowerCandidates: Array<{ note: Note; offset: number; deckIdx: number }> = [];

    for (let dist = 1; dist <= maxUpper; dist += 1) {
      const prevIdx = (((activeIndex - dist) % deck.length) + deck.length) % deck.length;
      const prevNote = deck[prevIdx];
      if (prevNote && !seen.has(prevNote.id)) {
        seen.add(prevNote.id);
        upperCandidates.push({ note: prevNote, offset: -dist, deckIdx: prevIdx });
      }
    }

    for (let dist = 1; dist <= maxLower; dist += 1) {
      const nextIdx = (activeIndex + dist) % deck.length;
      const nextNote = deck[nextIdx];
      if (nextNote && !seen.has(nextNote.id)) {
        seen.add(nextNote.id);
        lowerCandidates.push({ note: nextNote, offset: dist, deckIdx: nextIdx });
      }
    }

    // Furthest back first, front card last
    upperCandidates.reverse().forEach((c) => results.push(c));
    lowerCandidates.reverse().forEach((c) => results.push(c));
    results.push({ note: activeItem, offset: 0, deckIdx: activeIndex });
    return results;
  }, [deck, activeIndex, isMobileViewport]);

  const handleNavigateToNote = (targetId: string) => {
    const existsInDeck = deck.some((n) => n.id === targetId);
    if (!existsInDeck) {
      onFilterChange('all');
      onSearchChange('');
    }
    onSelectNote(targetId);
  };

  const edgeEntryOffset = isMobileViewport ? 3 : 4;

  return (
    <section
      className="flex flex-col flex-1 min-h-0 w-full max-w-[1200px] mx-auto px-0 md:px-6 pt-2 md:pt-6 pb-[calc(60px+env(safe-area-inset-bottom))] md:pb-14 overflow-hidden md:overflow-x-clip"
      aria-label="Vertical 3D Rolodex Wheel"
    >
      {/* Calm Touch-Sized Filter & Search Toolbar */}
      {!isCardEditing && (
        <div className="relative z-40 bg-transparent flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-3 px-3.5 md:px-0 pb-2 md:pb-4 shrink-0">
        {/* Mobile (< 768px): Horizontally scrollable compact filter pills */}
        <div
          className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap -mx-0.5 px-0.5"
          role="tablist"
          aria-label="Filter deck by note type"
        >
          {FILTER_OPTIONS.map((opt) => {
            const isActive = rolodexFilter === opt.value;
            const mobileLabel =
              opt.value === 'all'
                ? 'All'
                : opt.value === 'fleeting'
                ? 'Inbox'
                : opt.label;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onFilterChange(opt.value)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs min-h-[36px] font-medium rounded-full border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--cta-bg)] text-[var(--cta-text)] border-transparent'
                    : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.value !== 'all' && !isActive && (
                  <NoteTypeIcon type={opt.value} className="w-3.5 h-3.5" />
                )}
                <span>{mobileLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Tablet & Desktop (>= 768px): Existing dropdown filter */}
        <div ref={filterMenuRef} className="hidden md:block relative shrink-0">
          {(() => {
            const activeOpt =
              FILTER_OPTIONS.find((o) => o.value === rolodexFilter) ?? FILTER_OPTIONS[0];
            return (
              <button
                type="button"
                onClick={() => setFilterMenuOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={filterMenuOpen}
                aria-label="Filter deck by note type"
                className="inline-flex items-center justify-between gap-2.5 px-3.5 min-h-[44px] min-w-[148px] text-sm font-medium rounded-xl bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-muted)] text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="inline-flex items-center gap-2">
                  {activeOpt.value !== 'all' && (
                    <NoteTypeIcon type={activeOpt.value} className="w-4 h-4" />
                  )}
                  <span>{activeOpt.label}</span>
                </span>
                <IconChevronDown
                  className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                    filterMenuOpen ? 'rotate-180' : ''
                  }`}
                  stroke={1.75}
                  aria-hidden="true"
                />
              </button>
            );
          })()}

          {filterMenuOpen && (
            <div
              role="listbox"
              aria-label="Note type filter options"
              className="absolute left-0 top-[calc(100%+6px)] z-30 min-w-[180px] rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
            >
              {FILTER_OPTIONS.map((opt) => {
                const isActive = rolodexFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => {
                      onFilterChange(opt.value);
                      setFilterMenuOpen(false);
                    }}
                    className={`w-full px-3 min-h-[44px] rounded-lg flex items-center justify-between gap-3 text-sm transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--surface-muted)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {opt.value !== 'all' && (
                        <NoteTypeIcon type={opt.value} className="w-4 h-4" />
                      )}
                      <span>{opt.label}</span>
                    </span>
                    {isActive && (
                      <IconCheck className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div
          className={`${
            showMobileSearch ? 'flex' : 'hidden md:flex'
          } items-center gap-2 flex-1 md:flex-initial justify-end`}
        >
          <div
            style={
              isSearchHighlighted
                ? {
                    borderColor: 'var(--perm-accent)',
                    boxShadow: '0 0 0 4px color-mix(in srgb, var(--perm-accent) 28%, transparent)',
                  }
                : undefined
            }
            className={`relative flex-1 md:w-80 flex items-center rounded-xl border min-h-[44px] transition-all duration-700 motion-reduce:transition-none ${
              isTagFilterActive
                ? 'border-[color-mix(in_srgb,var(--perm-accent)_40%,var(--border))] bg-[color-mix(in_srgb,var(--perm-accent)_5%,var(--surface))]'
                : 'bg-[var(--surface)] border-[var(--border)] focus-within:border-[var(--border-strong)]'
            }`}
          >
            <IconSearch
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              stroke={1.75}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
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
              placeholder={
                SEARCH_SCOPE_OPTIONS.find((o) => o.value === searchScope)?.placeholder ??
                'Search notes or #tags...'
              }
              className="w-full min-w-0 flex-1 pl-10 pr-2 min-h-[44px] text-base md:text-sm bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />

            {/* Inline Scope Dropdown Trigger */}
            <div
              ref={scopeMenuRef}
              className="relative flex items-center shrink-0 border-l border-[var(--border)]/70"
            >
              <button
                type="button"
                onClick={() => setScopeMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={scopeMenuOpen}
                aria-label="Search scope"
                className={`text-xs font-medium px-2.5 min-h-[36px] flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                  isTagFilterActive
                    ? 'text-[var(--perm-accent)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>
                  {SEARCH_SCOPE_OPTIONS.find((o) => o.value === searchScope)?.label ?? 'All'}
                </span>
                <IconChevronDown className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
              </button>

              {scopeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Search scope options"
                  className="absolute right-0 top-[calc(100%+6px)] z-50 w-36 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
                >
                  {SEARCH_SCOPE_OPTIONS.map((opt) => {
                    const active = searchScope === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setSearchScope(opt.value);
                          setScopeMenuOpen(false);
                        }}
                        className={`w-full px-3 min-h-[44px] rounded-lg flex items-center justify-between text-sm transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--surface-muted)] text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && (
                          <IconCheck className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                title="Clear search (Esc)"
                className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <IconX className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        </div>
      )}

      {/* Empty State */}
      {deck.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-16 text-center">
          <div className="max-w-sm space-y-3 bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-8 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.06)]">
            <h2 className="font-serif text-xl font-medium tracking-tight text-[var(--text-primary)]">
              No matching notes
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {searchQuery
                ? `No notes matched "${searchQuery}" under the current filter.`
                : 'Capture a fleeting thought or literature note to add cards to your deck.'}
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] hover:opacity-90 rounded-full transition-colors cursor-pointer"
                >
                  <IconRotate className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                  <span>Clear search</span>
                </button>
              ) : rolodexFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => onFilterChange('all')}
                  className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] hover:opacity-90 rounded-full transition-colors cursor-pointer"
                >
                  <IconRotate className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                  <span>Reset Filters</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  onOpenCapture(rolodexFilter === 'all' ? 'fleeting' : rolodexFilter)
                }
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer"
              >
                <IconPlus className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <span>New Note</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* True Vertical 3D Rotating Rolodex Stage + Right-Side Quick-Flip Scrubber */
        <div
          onWheel={handleStageWheel}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishStageSwipe}
          onPointerCancel={finishStageSwipe}
          className={`relative flex-1 min-h-0 flex flex-col items-center ${
            isCardEditing ? 'justify-start py-2' : 'justify-center'
          }`}
        >
          {/* Center Row: Dead-Center Cylindrical 3D Card Wheel + Absolute Right Gutter Scrubber */}
          <div className="relative w-full flex items-center justify-center">
            <div
              className={`flex flex-col items-center flex-1 max-w-[660px] lg:max-w-[700px] mx-3.5 md:mx-auto min-w-0 ${
                isCardEditing ? 'pr-0' : 'pr-6 md:pr-0'
              }`}
            >
              {/* 3D Perspective Cylindrical Wheel Stack */}
              <div
                className={`w-full transition-[padding] duration-200 ease-out motion-reduce:transition-none ${
                  isCardEditing ? 'pt-2 pb-6 sm:pt-3' : 'pt-6 pb-7 md:py-[152px]'
                }`}
              >
                <div className="rolodex-stage relative w-full z-10">
                  <AnimatePresence initial={false} custom={flipDirection}>
                    {visibleCards
                      .filter(({ offset }) => !isCardEditing || offset === 0)
                      .map(({ note, offset }) => {
                      const isFront = offset === 0;
                      const pose = getWheelPose(
                        offset,
                        activeCardHeight,
                        isMobileViewport,
                        liveDragY
                      );
                      const enterPose = getWheelPose(
                        flipDirection >= 0 ? edgeEntryOffset : -edgeEntryOffset,
                        activeCardHeight,
                        isMobileViewport
                      );
                      const exitPose = getWheelPose(
                        flipDirection >= 0 ? -edgeEntryOffset : edgeEntryOffset,
                        activeCardHeight,
                        isMobileViewport
                      );

                      return (
                        <motion.div
                          key={note.id}
                          initial={{
                            y: enterPose.y,
                            z: enterPose.z,
                            rotateX: enterPose.rotateX,
                            scale: enterPose.scale,
                            opacity: 0,
                          }}
                          animate={{
                            y: pose.y,
                            z: pose.z,
                            rotateX: pose.rotateX,
                            scale: pose.scale,
                            opacity: pose.opacity,
                          }}
                          exit={{
                            y: exitPose.y,
                            z: exitPose.z,
                            rotateX: exitPose.rotateX,
                            scale: exitPose.scale,
                            opacity: 0,
                          }}
                          transition={
                            liveDragY !== 0
                              ? { type: 'spring', stiffness: 600, damping: 45 }
                              : isScrubbing
                              ? { type: 'spring', stiffness: 420, damping: 32 }
                              : WHEEL_SPRING
                          }
                          transformTemplate={({ y, z, rotateX, scale }) => {
                            const yVal =
                              y === undefined
                                ? '0px'
                                : typeof y === 'number'
                                ? `${y}px`
                                : y;
                            const zVal =
                              z === undefined
                                ? '0px'
                                : typeof z === 'number'
                                ? `${z}px`
                                : z;
                            const rxVal =
                              rotateX === undefined
                                ? '0deg'
                                : typeof rotateX === 'number'
                                ? `${rotateX}deg`
                                : rotateX;
                            const sVal = scale ?? 1;
                            return `translate3d(0, ${yVal}, ${zVal}) rotateX(${rxVal}) scale(${sVal})`;
                          }}
                          style={{
                            transformOrigin: 'center center',
                            zIndex: pose.zIndex,
                          }}
                          className={`rolodex-card-3d outline-none focus:outline-none focus-visible:outline-none ${
                            isFront
                              ? 'relative w-full'
                              : 'absolute inset-0 pointer-events-auto cursor-pointer'
                          }`}
                          onClick={
                            !isFront
                              ? () => {
                                  setFlipDirection(offset > 0 ? 1 : -1);
                                  onSelectNote(note.id);
                                }
                              : undefined
                          }
                          role={!isFront ? 'button' : undefined}
                          tabIndex={!isFront ? 0 : undefined}
                          onKeyDown={
                            !isFront
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setFlipDirection(offset > 0 ? 1 : -1);
                                    onSelectNote(note.id);
                                  }
                                }
                              : undefined
                          }
                          aria-label={
                            !isFront ? `Spin to card ${note.id}: ${note.title}` : undefined
                          }
                        >
                          {isFront ? (
                            <div
                              ref={activeCardWrapperRef}
                              style={{ boxShadow: pose.boxShadow }}
                              className={`rounded-2xl md:max-h-none md:overflow-visible transition-shadow duration-300 ${
                                isCardEditing
                                  ? 'flex-1 min-h-0 flex flex-col'
                                  : 'max-h-[415px] overflow-y-auto'
                              }`}
                            >
                              <NoteCardEditor
                                note={note}
                                allNotes={notes}
                                onUpdateNote={onUpdateNote}
                                onAddLink={onAddLink}
                                onRemoveLink={onRemoveLink}
                                onDeleteNote={onDeleteNote}
                                onNavigateNote={handleNavigateToNote}
                                onOpenDistill={onOpenDistill}
                                onPrintSingleCard={onPrintSingleCard}
                                onOpenHelp={onOpenHelp}
                                lockedHeight
                                onOpenMetadataSheet={() => setIsMetadataSheetOpen(true)}
                                showPrintGuides={showPrintGuides}
                                onTogglePrintGuides={onTogglePrintGuides}
                                printOptions={printOptions}
                                onTagClick={(tag) => {
                                  setSearchScope('tags');
                                  onSearchChange(tag);
                                  triggerSearchPulse();
                                }}
                                onBodyModeChange={(mode) =>
                                  setIsCardEditing(mode === 'edit' || mode === 'sketch')
                                }
                              />
                            </div>
                          ) : (
                            /* Cylindrical peeking card: exposed edge cleanly shows type icon + title (+ ID on wider screens) */
                            <div
                              style={{ boxShadow: pose.boxShadow }}
                              className={`w-full h-full rounded-2xl bg-[var(--surface)] border border-[var(--border)] px-4 sm:px-7 flex flex-col overflow-hidden ${
                                offset < 0
                                  ? 'justify-start pt-3 [mask-image:linear-gradient(to_top,black_35%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_top,black_35%,transparent_100%)] md:[mask-image:none] md:[-webkit-mask-image:none]'
                                  : 'justify-end pb-3 [mask-image:linear-gradient(to_bottom,black_35%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_35%,transparent_100%)] md:[mask-image:none] md:[-webkit-mask-image:none]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3 min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  <NoteTypeIcon type={note.type} className="w-4 h-4" />
                                  <span className="text-sm font-medium text-[var(--text-primary)]/85 truncate">
                                    {note.title || 'Untitled note'}
                                  </span>
                                </div>
                                <span className="hidden sm:inline font-mono text-xs tabular-nums text-[var(--text-muted)] shrink-0">
                                  {note.id}
                                </span>
                              </div>
                            </div>
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </div>

              {/* Centered Capture Action (Desktop, hidden during Edit mode) */}
              {!isCardEditing && (
                <div className="hidden lg:flex items-center justify-center mt-5 xl:mt-10 z-30">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCapture(rolodexFilter === 'all' ? 'fleeting' : rolodexFilter)
                    }
                    aria-label="Capture new note"
                    title="Quick Capture new fleeting or literature note (Cmd/Ctrl + K)"
                    className="inline-flex items-center gap-2 px-6 min-h-[44px] rounded-full theme-cta shadow-sm text-sm font-medium tracking-wide active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span>+ CAPTURE</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right-Side Vertical Quick-Flip Scrubber (absolute in right gutter, hidden during Edit mode) */}
            {!isCardEditing && (
              <div className="absolute top-1/2 -translate-y-1/2 right-1 md:right-3.5 z-20">
                <RolodexScrubber
                  deck={deck}
                  activeIndex={activeIndex}
                  onJumpToIndex={jumpToIndex}
                  onScrubbingChange={setIsScrubbing}
                />
              </div>
            )}
          </div>

          {/* Mobile & Tablet Vertical Navigation Controls (↑ Prev / + Capture / Next ↓) */}
          {!isCardEditing && (
            <div className="lg:hidden flex-1 md:flex-none flex items-center justify-center w-full z-30">
              <div className="md:mt-5 md:mb-1.5 mx-3.5 md:mx-auto pr-6 md:pr-0 shrink-0 w-full max-w-[720px] flex items-center justify-between gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => stepDeck(-1)}
                  disabled={deck.length <= 1}
                  aria-label="Previous card"
                  className="inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] active:text-[var(--text-primary)] bg-transparent border-0 md:px-5 md:min-h-[44px] md:text-sm md:text-[var(--text-primary)] md:bg-[var(--surface)] md:border md:border-[var(--border)] md:rounded-full md:hover:bg-[var(--surface-muted)] md:shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <span>↑&nbsp;Prev</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenCapture(rolodexFilter === 'all' ? 'fleeting' : rolodexFilter)
                  }
                  aria-label="Capture new note"
                  title="Quick Capture new fleeting or literature note (Cmd/Ctrl + K)"
                  className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] bg-transparent border-0 md:px-5 md:min-h-[44px] md:text-sm md:font-medium md:tracking-wide md:rounded-full md:bg-[var(--cta-bg)] md:hover:bg-[var(--cta-bg-hover)] md:text-[var(--cta-text)] md:shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                >
                  <span className="md:hidden">+ Capture</span>
                  <span className="hidden md:inline">+ CAPTURE</span>
                </button>

                <button
                  type="button"
                  onClick={() => stepDeck(1)}
                  disabled={deck.length <= 1}
                  aria-label="Next card"
                  className="inline-flex items-center justify-center px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] active:text-[var(--text-primary)] bg-transparent border-0 md:px-5 md:min-h-[44px] md:text-sm md:text-[var(--text-primary)] md:bg-[var(--surface)] md:border md:border-[var(--border)] md:rounded-full md:hover:bg-[var(--surface-muted)] md:shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <span className="md:hidden">Next&nbsp;↓</span>
                  <span className="hidden md:inline">↓&nbsp;Next</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Slide-Up Overlay Sheet for Tags & Connections (keeps 3D wheel geometry locked) */}
      <TagsConnectionsSheet
        isOpen={isMetadataSheetOpen}
        note={activeNote}
        allNotes={notes}
        onClose={() => setIsMetadataSheetOpen(false)}
        onUpdateNote={onUpdateNote}
        onAddLink={onAddLink}
        onRemoveLink={onRemoveLink}
        onNavigateNote={handleNavigateToNote}
      />
    </section>
  );
};
