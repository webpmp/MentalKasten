import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { IconX } from '@tabler/icons-react';

interface NamingHelpSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

const NAMING_TEMPLATES: Array<{
  type: string;
  template: string;
  examples: string[];
}> = [
  {
    type: 'Permanent (Idea / Claim)',
    template: '[Subject] + [Verb] + [Effect]',
    examples: [
      'Constraints boost creativity',
      'Context switching kills deep work',
      'Small batches reduce cycle time',
    ],
  },
  {
    type: 'Concept / Definition',
    template: '[Core Noun Phrase]',
    examples: ['Pairwise comparison', 'Opportunity cost', 'Atomic note'],
  },
  {
    type: 'Structure / Hub Note',
    template: 'MOC - [Broad Topic]  or  § [Topic]',
    examples: ['MOC - DesignOps', '§ Systems Thinking'],
  },
  {
    type: 'Literature / Source Note',
    template: '@[AuthorYear] - [Short Title]',
    examples: [
      '@Luhmann1981 - Communicating with Slip Boxes',
      '@Ahrens2017 - How to Take Smart Notes',
    ],
  },
  {
    type: 'Process / Framework',
    template: '[Action] - [Target]',
    examples: [
      'Triage - Incoming design requests',
      'Audit - Accessibility checklist',
    ],
  },
];

export const NamingHelpSheet: React.FC<NamingHelpSheetProps> = ({
  isOpen,
  onClose,
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);
  const dragYRef = useRef(0);
  const dismissTimerRef = useRef<number | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);

  // Close on Escape and lock background scroll while open
  useEffect(() => {
    if (!isOpen) {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      setDragY(0);
      dragYRef.current = 0;
      setIsDragging(false);
      dragStartYRef.current = null;
      return;
    }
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

  useEffect(() => {
    if (!isOpen) return;

    const handleTouchStart = (e: TouchEvent, fromBody: boolean) => {
      if (window.innerWidth >= 768) return;
      if (fromBody && scrollBodyRef.current && scrollBodyRef.current.scrollTop > 0) {
        return;
      }
      dragStartYRef.current = e.touches[0].clientY;
      dragStartTimeRef.current = Date.now();
      dragYRef.current = 0;
      setIsDragging(true);
    };

    const handleTouchMove = (e: TouchEvent, fromBody: boolean) => {
      if (dragStartYRef.current === null) return;
      if (fromBody && scrollBodyRef.current && scrollBodyRef.current.scrollTop > 0) {
        dragStartYRef.current = null;
        setIsDragging(false);
        setDragY(0);
        dragYRef.current = 0;
        return;
      }
      const deltaY = Math.max(0, e.touches[0].clientY - dragStartYRef.current);
      if (deltaY > 0 && e.cancelable) {
        e.preventDefault();
      }
      dragYRef.current = deltaY;
      setDragY(deltaY);
    };

    const handleTouchEnd = () => {
      if (dragStartYRef.current === null) return;
      const currentDragY = dragYRef.current;
      const elapsed = Math.max(1, Date.now() - dragStartTimeRef.current);
      const velocity = currentDragY / elapsed;
      const shouldDismiss = currentDragY > 110 || (currentDragY > 45 && velocity > 0.5);

      dragStartYRef.current = null;
      setIsDragging(false);

      if (shouldDismiss) {
        setDragY(window.innerHeight);
        dismissTimerRef.current = window.setTimeout(() => {
          dismissTimerRef.current = null;
          onClose();
        }, 220);
      } else {
        dragYRef.current = 0;
        setDragY(0);
      }
    };

    const header = headerRef.current;
    const body = scrollBodyRef.current;
    const onHeaderStart = (e: TouchEvent) => handleTouchStart(e, false);
    const onHeaderMove = (e: TouchEvent) => handleTouchMove(e, false);
    const onBodyStart = (e: TouchEvent) => handleTouchStart(e, true);
    const onBodyMove = (e: TouchEvent) => handleTouchMove(e, true);

    header?.addEventListener('touchstart', onHeaderStart, { passive: true });
    header?.addEventListener('touchmove', onHeaderMove, { passive: false });
    header?.addEventListener('touchend', handleTouchEnd, { passive: true });
    header?.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    body?.addEventListener('touchstart', onBodyStart, { passive: true });
    body?.addEventListener('touchmove', onBodyMove, { passive: false });
    body?.addEventListener('touchend', handleTouchEnd, { passive: true });
    body?.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      header?.removeEventListener('touchstart', onHeaderStart);
      header?.removeEventListener('touchmove', onHeaderMove);
      header?.removeEventListener('touchend', handleTouchEnd);
      header?.removeEventListener('touchcancel', handleTouchEnd);

      body?.removeEventListener('touchstart', onBodyStart);
      body?.removeEventListener('touchmove', onBodyMove);
      body?.removeEventListener('touchend', handleTouchEnd);
      body?.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="naming-help-sheet-title"
          onWheel={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
        >
          {/* Dimmed Backdrop */}
          <motion.div
            key="help-backdrop"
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
            key="help-panel"
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            style={{
              transform: `translateY(${dragY}px)`,
              transition: isDragging
                ? 'none'
                : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative z-10 w-full max-w-3xl max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] overflow-hidden"
          >
            {/* Mobile Grab Handle + Swipeable Header */}
            <div ref={headerRef} className="shrink-0 touch-pan-x">
              <div className="sm:hidden flex justify-center pt-3 pb-1">
                <span
                  className="w-10 h-1 rounded-full bg-[var(--border-strong)]/70"
                  aria-hidden="true"
                />
              </div>

              {/* Sheet Header */}
              <div className="px-6 sm:px-7 pt-4 pb-4 border-b border-[var(--border)]/50 flex items-center justify-between gap-3">
                <h2
                  id="naming-help-sheet-title"
                  className="text-lg font-semibold text-[var(--text-primary)] truncate leading-snug"
                >
                  MentalKasten Guide
                </h2>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close MentalKasten Guide"
                  className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
                >
                  <IconX className="w-5 h-5" stroke={1.75} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div
              ref={scrollBodyRef}
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll px-6 sm:px-7 py-6 space-y-8 pb-[calc(1.75rem+env(safe-area-inset-bottom))]"
            >
              {/* 1. Inline Linking Quick Guide */}
              <section className="space-y-3" aria-label="Inline linking quick guide">
                <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                  Inline Linking Quick Guide
                </h3>

                <div className="rounded-2xl bg-[var(--surface-muted)]/45 p-4 sm:p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Link directly in a sentence
                    </div>
                    <p className="text-[15px] leading-relaxed text-[var(--text-primary)]">
                      “This fails when teams over-index on velocity, which creates{' '}
                      <code className="font-mono text-[13.5px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                        [[Technical Debt]]
                      </code>
                      .”
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--border)]/50 space-y-1.5">
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      Use an alias for natural phrasing
                    </div>
                    <p className="text-[14px] leading-relaxed text-[var(--text-primary)]">
                      <code className="font-mono text-[13px] bg-[var(--surface)] px-2 py-1 rounded-md text-[var(--text-primary)] break-all">
                        [[Full Note Title That Is Very Specific|short alias]]
                      </code>
                    </p>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed pt-0.5">
                      Preview renders only{' '}
                      <span className="font-medium text-[var(--text-primary)] bg-[var(--surface)] px-1.5 py-0.5 rounded-md underline decoration-[var(--border-strong)] underline-offset-2">
                        short alias
                      </span>{' '}
                      as a clickable link to the target card. Type{' '}
                      <code className="font-mono text-[12.5px] bg-[var(--surface)] px-1.5 py-0.5 rounded">
                        [[
                      </code>{' '}
                      or tap <span className="font-medium text-[var(--text-primary)]">the link icon in the editor toolbar</span>{' '}
                      at any cursor position—or highlight text first to turn it into an alias.
                    </p>
                  </div>
                </div>
              </section>

              {/* 2. Zettelkasten Naming Templates Table */}
              <section className="space-y-3" aria-label="Zettelkasten naming templates">
                <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                  Zettelkasten Naming Templates
                </h3>

                <div className="rounded-2xl bg-[var(--surface-muted)]/40 overflow-hidden">
                  <div className="overflow-x-auto paper-scroll">
                    <table className="w-full min-w-[600px] text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--border)]/60 text-xs font-semibold text-[var(--text-secondary)]">
                          <th className="py-3 px-4 w-[28%]">Note Type</th>
                          <th className="py-3 px-4 w-[32%]">Template</th>
                          <th className="py-3 px-4 w-[40%]">Examples</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]/50 text-sm">
                        {NAMING_TEMPLATES.map((row) => (
                          <tr key={row.type} className="align-top">
                            <td className="py-3.5 px-4 font-medium text-[var(--text-primary)]">
                              {row.type}
                            </td>
                            <td className="py-3.5 px-4">
                              <code className="font-mono text-[12.5px] text-[var(--text-primary)] bg-[var(--surface)] px-2 py-0.5 rounded-md inline-block leading-relaxed">
                                {row.template}
                              </code>
                            </td>
                            <td className="py-3.5 px-4 text-[var(--text-secondary)] leading-relaxed">
                              <ul className="space-y-1">
                                {row.examples.map((ex) => (
                                  <li key={ex}>{ex}</li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              {/* 3. Title Rules (3–6 Words) */}
              <section className="space-y-3" aria-label="Title rules">
                <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                  Title Rules (3–6 Words)
                </h3>

                <ol className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Drop filler starters:
                    </span>{' '}
                    Cut “How to…”, “Why…”, “Thoughts on…”, and “The importance of…”.
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Use strong single verbs:
                    </span>{' '}
                    Replace “leads to an increase in” with{' '}
                    <em className="text-[var(--text-primary)]">drives</em>,{' '}
                    <em className="text-[var(--text-primary)]">blocks</em>,{' '}
                    <em className="text-[var(--text-primary)]">reduces</em>, or{' '}
                    <em className="text-[var(--text-primary)]">enables</em>.
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Run the sentence test:
                    </span>{' '}
                    Read “This works because{' '}
                    <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded text-[var(--text-primary)]">
                      [[Your Title]]
                    </code>
                    .” If it sounds clunky, trim words or use an alias:{' '}
                    <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded text-[var(--text-primary)]">
                      [[Full Note Title|short alias]]
                    </code>
                    .
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Optional timestamp ID:
                    </span>{' '}
                    Prepend{' '}
                    <code className="font-mono text-[13px] tabular-nums bg-[var(--surface)] px-1.5 py-0.5 rounded text-[var(--text-primary)]">
                      YYYYMMDDHHMM
                    </code>{' '}
                    (e.g.,{' '}
                    <code className="font-mono text-[13px] tabular-nums bg-[var(--surface)] px-1.5 py-0.5 rounded text-[var(--text-primary)]">
                      202612231100 Constraints boost creativity
                    </code>
                    ) for chronological sorting.
                  </li>
                </ol>
              </section>

              {/* Tags & Connections Best Practices */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Tags &amp; Connections Best Practices
                </h3>

                <ul className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Tags (1–3 max):
                    </span>{' '}
                    Keep tags tight so notes stay scannable and fit cleanly on printed index
                    cards. Aim for 2–3 high-signal entry points per note rather than cataloging
                    every keyword.
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Connections (no hard limit):
                    </span>{' '}
                    Regular permanent notes typically hold{' '}
                    <strong className="font-medium text-[var(--text-primary)]">
                      2–5 direct links
                    </strong>
                    . Because atomic notes stay focused on one idea, they naturally self-limit—if
                    a standard note collects 15–20+ links, consider splitting it.
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Hub &amp; Structure Notes:
                    </span>{' '}
                    Maps of content or structure notes are designed to act as tables of contents,
                    so dozens of organized links on a hub note is completely normal.
                  </li>
                  <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      Meaning over count:
                    </span>{' '}
                    Link only when there is a clear relationship (supports, disagrees, extends, or
                    relates)—not just because two notes share a word.
                  </li>
                </ul>
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
