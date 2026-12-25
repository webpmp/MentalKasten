import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Note } from '../types/note';
import { NoteTypeIcon } from './NoteTypeIcon';

interface RolodexScrubberProps {
  deck: Note[];
  activeIndex: number;
  onJumpToIndex: (index: number) => void;
  onScrubbingChange?: (scrubbing: boolean) => void;
}

const TOOLTIP_DISMISS_MS = 950;

export const RolodexScrubber: React.FC<RolodexScrubberProps> = ({
  deck,
  activeIndex,
  onJumpToIndex,
  onScrubbingChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const [trackHeight, setTrackHeight] = useState(348);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const usable = Math.max(100, el.clientHeight - 32);
      setTrackHeight(usable);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = deck.length;
  const ratio = count > 1 ? activeIndex / (count - 1) : 0.5;
  const activeCard = deck[activeIndex] ?? null;

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const showTooltip = useCallback(() => {
    clearHideTimer();
    setTooltipVisible(true);
  }, [clearHideTimer]);

  const scheduleHideTooltip = useCallback(() => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setTooltipVisible(false);
    }, TOOLTIP_DISMISS_MS);
  }, [clearHideTimer]);

  useEffect(() => {
    return () => {
      clearHideTimer();
    };
  }, [clearHideTimer]);

  const indexFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el || count <= 1) return 0;
      const rect = el.getBoundingClientRect();
      const pad = 16;
      const usableHeight = Math.max(1, rect.height - pad * 2);
      const clamped = Math.max(0, Math.min(usableHeight, clientY - rect.top - pad));
      const nextRatio = clamped / usableHeight;
      return Math.round(nextRatio * (count - 1));
    },
    [count]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    showTooltip();
    setIsScrubbing(true);
    onScrubbingChange?.(true);
    const nextIdx = indexFromClientY(e.clientY);
    if (nextIdx !== activeIndex) {
      onJumpToIndex(nextIdx);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || count <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    showTooltip();
    const nextIdx = indexFromClientY(e.clientY);
    if (nextIdx !== activeIndex) {
      onJumpToIndex(nextIdx);
    }
  };

  const endScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsScrubbing(false);
    onScrubbingChange?.(false);
    scheduleHideTooltip();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      onJumpToIndex(Math.min(count - 1, activeIndex + 1));
      showTooltip();
      scheduleHideTooltip();
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      onJumpToIndex(Math.max(0, activeIndex - 1));
      showTooltip();
      scheduleHideTooltip();
    } else if (e.key === 'Home') {
      e.preventDefault();
      onJumpToIndex(0);
      showTooltip();
      scheduleHideTooltip();
    } else if (e.key === 'End') {
      e.preventDefault();
      onJumpToIndex(count - 1);
      showTooltip();
      scheduleHideTooltip();
    }
  };

  // Render clean evenly-spaced visual ticks (max 21 so huge decks stay calm)
  const tickCount = Math.min(count, 21);
  const ticks = Array.from({ length: tickCount }, (_, i) =>
    tickCount === 1 ? 0.5 : i / (tickCount - 1)
  );

  // Adaptive landmark labels (per-item detection for mixed decks) with 28px collision guard
  const landmarks: Array<{ index: number; label: string; ratio: number }> = [];
  if (count > 1) {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const TS_RE = /^(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{4}$/;

    const uniqueMonths = Array.from(
      new Set(
        deck
          .map((n) => {
            const m = n.id.match(TS_RE);
            return m ? `${m[1]}-${m[2]}` : null;
          })
          .filter((x): x is string => x !== null)
      )
    );
    const tsMode =
      uniqueMonths.length > 48
        ? 'year'
        : uniqueMonths.length > 12
        ? 'quarter'
        : 'month';

    const seenTs = new Set<string>();
    const seenTrunks = new Set<string>();
    const trunkCandidates: Array<{ index: number; label: string; ratio: number }> = [];
    const tsCandidates: Array<{ index: number; label: string; ratio: number }> = [];

    deck.forEach((n, idx) => {
      const m = n.id.match(TS_RE);
      if (m) {
        const yyyy = m[1];
        const yy = yyyy.slice(2, 4);
        const mm = Number(m[2]);
        const key =
          tsMode === 'year'
            ? yyyy
            : tsMode === 'quarter'
            ? `${yyyy}-Q${Math.ceil(mm / 3)}`
            : `${yyyy}-${m[2]}`;
        const label =
          tsMode === 'year'
            ? yyyy
            : tsMode === 'quarter'
            ? `Q${Math.ceil(mm / 3)} '${yy}`
            : `${monthNames[mm - 1]} '${yy}`;
        if (!seenTs.has(key)) {
          seenTs.add(key);
          tsCandidates.push({ index: idx, label, ratio: idx / (count - 1) });
        }
        return;
      }

      const rootMatch = n.id.match(/^\d+/);
      const rootLabel = rootMatch ? rootMatch[0] : '';
      if (rootLabel && !seenTrunks.has(rootLabel)) {
        seenTrunks.add(rootLabel);
        trunkCandidates.push({ index: idx, label: rootLabel, ratio: idx / (count - 1) });
      }
    });

    const sampleStep =
      trunkCandidates.length > 12 ? Math.ceil(trunkCandidates.length / 12) : 1;
    const sampledTrunks = trunkCandidates.filter((_, i) => i % sampleStep === 0);

    const rawCandidates = [...sampledTrunks, ...tsCandidates].sort(
      (a, b) => a.index - b.index
    );

    // Apply 28px minimum vertical spacing collision guard
    let lastY = -Infinity;
    for (const c of rawCandidates) {
      const y = c.ratio * trackHeight;
      if (y - lastY >= 28) {
        landmarks.push(c);
        lastY = y;
      }
    }
  }

  if (count < 2) {
    return (
      <div
        data-scrubber="true"
        aria-hidden="true"
        className="relative flex flex-col items-center select-none shrink-0 z-40 pointer-events-none"
      >
        <div
          tabIndex={-1}
          aria-disabled="true"
          className="relative w-11 min-w-[44px] h-[260px] sm:h-[320px] md:h-[380px] flex items-center justify-center pointer-events-none cursor-default"
        >
          <div className="relative w-2 h-full rounded-full bg-[var(--border)]/60" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-scrubber="true"
      className="relative flex flex-col items-center select-none shrink-0 z-40"
    >
      {/* Interactive 44px-wide touch hit track */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Quick-flip Rolodex scrubber"
        aria-orientation="vertical"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={activeIndex + 1}
        aria-valuetext={
          activeCard
            ? `Card ${activeIndex + 1} of ${count}: ${activeCard.id} ${activeCard.title}`
            : undefined
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
            showTooltip();
          }
        }}
        onPointerLeave={() => {
          if (!isScrubbing) {
            scheduleHideTooltip();
          }
        }}
        onKeyDown={handleKeyDown}
        style={{ touchAction: 'none' }}
        className="relative w-11 min-w-[44px] h-[260px] sm:h-[320px] md:h-[380px] flex items-center justify-center cursor-ns-resize focus:outline-none group"
      >
        {/* Subtle vertical track capsule */}
        <div
          className={`relative w-2 h-full rounded-full transition-colors ${
            isScrubbing
              ? 'bg-[var(--border-strong)]/70'
              : 'bg-[var(--surface-muted)] border border-[var(--border)] group-hover:bg-[var(--border)]/60'
          }`}
        >
          {/* Subtle wheel index ticks */}
          <div className="absolute inset-y-4 inset-x-0 pointer-events-none">
            {ticks.map((t, idx) => {
              const isNearActive = Math.abs(t - ratio) < 0.04;
              return (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{ top: `${t * 100}%` }}
                  className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all pointer-events-none ${
                    isNearActive
                      ? 'w-1.5 h-1.5 opacity-0'
                      : 'w-1 h-px bg-[var(--text-muted)]/45'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Gliding Physical Thumb Handle & Floating Tooltip anchored cleanly to inset-y-4 */}
        <div className="absolute inset-y-4 inset-x-0 pointer-events-none">
          <motion.div
            aria-hidden="true"
            animate={{
              top: `${ratio * 100}%`,
              scale: isScrubbing ? 1.15 : 1,
            }}
            transition={
              isScrubbing
                ? { type: 'spring', stiffness: 700, damping: 42 }
                : { type: 'spring', stiffness: 320, damping: 28 }
            }
            className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2"
          >
            <div
              className="w-3.5 h-9 rounded-full shadow-md border border-[var(--surface)] transition-shadow"
              style={{
                backgroundColor: 'var(--cta-bg)',
                boxShadow: isScrubbing
                  ? '0 0 0 5px color-mix(in srgb, var(--cta-bg) 18%, transparent), 0 6px 16px -4px rgba(0,0,0,0.28)'
                  : '0 3px 10px -2px rgba(0,0,0,0.2)',
              }}
            />
          </motion.div>

          {/* Subtle Desktop/iPad Landmark Labels on left side of track */}
          {landmarks.length > 0 && (
            <div
              aria-hidden="true"
              className="hidden md:block absolute inset-y-4 right-[calc(100%+6px)] pointer-events-none"
            >
              {landmarks.map((lm) => (
                <span
                  key={lm.label}
                  style={{ top: `${lm.ratio * 100}%` }}
                  className="absolute right-0 -translate-y-1/2 font-mono text-[10px] leading-none text-[var(--text-muted)] text-right whitespace-nowrap"
                >
                  {lm.label}
                </span>
              ))}
            </div>
          )}

          {/* Compact Floating Pill ({note.id} · {index + 1}/{total}) with smooth auto-dismiss */}
          {activeCard && (
            <motion.div
              aria-hidden="true"
              animate={{ top: `${ratio * 100}%` }}
              transition={
                isScrubbing
                  ? { type: 'spring', stiffness: 700, damping: 42 }
                  : { type: 'spring', stiffness: 360, damping: 30 }
              }
              className={`pointer-events-none absolute right-[calc(100%+10px)] -translate-y-1/2 z-50 transition-opacity duration-200 ${
                tooltipVisible ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="px-3 py-1.5 rounded-full bg-[var(--surface)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-[0_8px_24px_-6px_rgba(0,0,0,0.18)] flex items-center gap-1.5 whitespace-nowrap">
                <NoteTypeIcon type={activeCard.type} className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)] whitespace-nowrap">
                  {activeCard.id}
                </span>
                <span className="font-mono text-[11px] font-normal tabular-nums text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                  · {activeIndex + 1}/{count}
                </span>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};
