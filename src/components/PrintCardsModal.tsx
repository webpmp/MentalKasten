import React, { useEffect, useMemo, useState } from 'react';
import { IconPrinter, IconX } from '@tabler/icons-react';
import {
  Note,
  PrintFormat,
  PrintOptions,
  PrintOrientation,
  PrintScope,
} from '../types/note';
import {
  formatContentForPrint,
  getPrintCharBudget,
  paginateMarkdownContent,
  PrintCardItem,
  PrintSketchCardItem,
} from './PrintSheetRenderer';

interface PrintCardsModalProps {
  isOpen: boolean;
  options: PrintOptions;
  notesToPrint: Note[];
  allNotes: Note[];
  currentCardTitle?: string;
  onChangeOptions: (patch: Partial<PrintOptions>) => void;
  onClose: () => void;
  onExecutePrint: () => void;
}

const SCOPE_CHOICES: Array<{ id: PrintScope; label: string }> = [
  { id: 'all', label: 'All Active' },
  { id: 'filtered', label: 'Current Filtered View' },
  { id: 'permanent', label: 'Permanent Only' },
  { id: 'current', label: 'Current Card Only' },
];

const ORIENTATION_CHOICES: Array<{ id: PrintOrientation; label: string }> = [
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
];

const FORMAT_CHOICES: Array<{
  id: PrintFormat;
  label: string;
  sublabel: Record<PrintOrientation, string>;
}> = [
  {
    id: 'sheet-4up',
    label: 'US Letter / A4 Sheet',
    sublabel: {
      landscape: '2 horizontal cards per page · Portrait cut-out',
      portrait: '2 horizontal cards per page · Portrait cut-out',
    },
  },
  {
    id: 'card-4x6',
    label: '4×6" Index Card',
    sublabel: {
      landscape: '1 card per page · Landscape 6×4 in',
      portrait: '1 card per page · Landscape 6×4 in',
    },
  },
  {
    id: 'card-3x5',
    label: '3×5" Index Card',
    sublabel: {
      landscape: '1 card per page · Landscape 5×3 in',
      portrait: '1 card per page · Landscape 5×3 in',
    },
  },
];

export const PrintCardsModal: React.FC<PrintCardsModalProps> = ({
  isOpen,
  options,
  notesToPrint,
  allNotes,
  currentCardTitle,
  onChangeOptions,
  onClose,
  onExecutePrint,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const [previewPageIndex, setPreviewPageIndex] = useState(0);
  const [mobileTab, setMobileTab] = useState<'preview' | 'configure'>('preview');

  useEffect(() => {
    if (isOpen) setMobileTab('preview');
  }, [isOpen]);

  const notesMap = useMemo(
    () => new Map(allNotes.map((n) => [n.id, n])),
    [allNotes]
  );

  const flattenedPreviewCards = useMemo(() => {
    const budget = getPrintCharBudget(options.format);
    const items: Array<
      | {
          kind: 'note';
          note: Note;
          pageContent: string;
          pageIndex: number;
          totalPages: number;
        }
      | {
          kind: 'sketch';
          note: Note;
          sketch: { id: string; dataUrl: string };
          sketchIndex: number;
        }
    > = [];
    for (const note of notesToPrint) {
      const pages = paginateMarkdownContent(
        formatContentForPrint(note.content, notesMap),
        budget
      );
      pages.forEach((pageContent, pageIndex) => {
        items.push({ kind: 'note', note, pageContent, pageIndex, totalPages: pages.length });
      });
      if (options.showAttachment && note.sketches && note.sketches.length > 0) {
        note.sketches.forEach((sketch, sketchIndex) => {
          items.push({ kind: 'sketch', note, sketch, sketchIndex });
        });
      }
    }
    return items;
  }, [notesToPrint, options.format, options.showAttachment]);

  const cardsPerPage = options.format === 'sheet-4up' ? 2 : 1;
  const totalPreviewPages = Math.max(
    1,
    Math.ceil(flattenedPreviewCards.length / cardsPerPage)
  );
  const clampedPageIndex = Math.max(0, Math.min(previewPageIndex, totalPreviewPages - 1));

  useEffect(() => {
    setPreviewPageIndex(0);
  }, [options.scope, options.format, options.showLinks, options.showAttachment, options.showCropMarks]);

  useEffect(() => {
    if (!isOpen) return;
    const onArrowKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPreviewPageIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPreviewPageIndex((i) => Math.min(totalPreviewPages - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onArrowKey);
    return () => window.removeEventListener('keydown', onArrowKey);
  }, [isOpen, totalPreviewPages]);

  if (!isOpen) return null;

  const pageStart = clampedPageIndex * cardsPerPage;
  const previewCards = flattenedPreviewCards.slice(pageStart, pageStart + cardsPerPage);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/40 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-cards-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[960px] max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_28px_72px_-12px_rgba(0,0,0,0.25)] overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border)]/70 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--surface-muted)] flex items-center justify-center shrink-0">
              <IconPrinter className="w-4 h-4 text-[var(--text-primary)]" stroke={1.75} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="print-cards-heading"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Print Hard-Copy Index Cards
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close print modal"
          >
            <IconX className="w-5 h-5" stroke={1.75} />
          </button>
        </div>

        {/* Mobile-Only 2-Tab Switcher (Preview | Configure) */}
        <div className="md:hidden px-4 py-2 border-b border-[var(--border)]/70 bg-[var(--surface-muted)]/40 shrink-0">
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)]"
            role="tablist"
            aria-label="Print dialog sections"
          >
            {(['preview', 'configure'] as const).map((tab) => {
              const active = mobileTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileTab(tab)}
                  className={`min-h-[36px] text-xs font-medium rounded-lg transition-all cursor-pointer capitalize ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content: Options Left + Live Mini Preview Right */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col lg:grid lg:grid-cols-12 lg:gap-6 lg:overflow-y-auto lg:p-6 paper-scroll">
          {/* LEFT: Print Configuration */}
          <div
            className={`${
              mobileTab === 'configure' ? 'block' : 'hidden'
            } lg:block flex-1 min-h-0 overflow-y-auto p-4 lg:p-0 lg:order-1 lg:col-span-5 space-y-5`}
          >
            {/* Scope Selector */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                What to Print
              </h3>
              <div className="grid grid-cols-1 gap-1.5">
                {SCOPE_CHOICES.map((choice) => {
                  const selected = options.scope === choice.id;
                  const disabled = choice.id === 'current' && !currentCardTitle;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => onChangeOptions({ scope: choice.id })}
                      className={`w-full text-left px-4 min-h-[44px] rounded-xl border text-sm font-medium transition-all cursor-pointer disabled:opacity-40 flex items-center justify-between gap-2 ${
                        selected
                          ? 'theme-cta border-transparent'
                          : 'bg-[var(--surface)] text-[var(--text-primary)] border-[var(--border)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <span>{choice.label}</span>
                      {choice.id === 'current' && currentCardTitle && (
                        <span
                          className={`truncate max-w-[140px] text-xs font-normal ${
                            selected ? 'opacity-80' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {currentCardTitle}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paper / Index Card Format */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Paper &amp; Card Format
              </h3>

              <div className="grid grid-cols-1 gap-1.5">
                {FORMAT_CHOICES.map((fmt) => {
                  const selected = options.format === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() =>
                        onChangeOptions({
                          format: fmt.id,
                          orientation: fmt.id === 'sheet-4up' ? 'portrait' : 'landscape',
                        })
                      }
                      className={`w-full text-left px-4 py-2.5 rounded-xl border transition-all cursor-pointer min-h-[52px] ${
                        selected
                          ? 'bg-[var(--surface-muted)] border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]/10'
                          : 'bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-muted)]/55'
                      }`}
                    >
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {fmt.label}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {fmt.sublabel[options.orientation]}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Include Checkboxes */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Include on Cards
              </h3>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] p-3 space-y-0.5">
                {[
                  {
                    key: 'showLinks' as const,
                    label: 'Show Tags & Links',
                  },
                  {
                    key: 'showAttachment' as const,
                    label: 'Show Sketch',
                  },
                  ...(options.format === 'sheet-4up'
                    ? [
                        {
                          key: 'showCropMarks' as const,
                          label: 'Include Cut Lines / Crop Marks',
                        },
                      ]
                    : []),
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer select-none min-h-[44px]"
                  >
                    <input
                      type="checkbox"
                      checked={options[item.key]}
                      onChange={(e) =>
                        onChangeOptions({ [item.key]: e.target.checked })
                      }
                      className="w-4 h-4 rounded border-[var(--border-strong)]"
                      style={{ accentColor: 'var(--cta-bg)' }}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT: Live Physical Print Preview (Strict Monochrome Output) */}
          <div
            className={`${
              mobileTab === 'preview' ? 'flex' : 'hidden'
            } lg:flex flex-1 min-h-0 flex-col overflow-y-auto p-4 lg:p-0 lg:order-2 lg:col-span-7 bg-[var(--surface)]`}
          >
            <div className="flex items-center justify-between text-sm text-[var(--text-secondary)] mb-2.5">
              <span className="font-medium text-[var(--text-primary)] whitespace-nowrap">
                Print Preview
              </span>
              <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                <button
                  type="button"
                  onClick={() => setPreviewPageIndex((i) => Math.max(0, i - 1))}
                  disabled={clampedPageIndex === 0}
                  aria-label="Previous preview page"
                  className="whitespace-nowrap px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition-colors"
                >
                  ← Prev
                </button>
                <span className="whitespace-nowrap">
                  {flattenedPreviewCards.length === 0
                    ? 'No cards selected'
                    : options.format === 'sheet-4up'
                    ? `Page ${clampedPageIndex + 1} of ${totalPreviewPages}`
                    : `Card ${clampedPageIndex + 1} of ${flattenedPreviewCards.length}`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPageIndex((i) => Math.min(totalPreviewPages - 1, i + 1))
                  }
                  disabled={clampedPageIndex >= totalPreviewPages - 1}
                  aria-label="Next preview page"
                  className="whitespace-nowrap px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer disabled:cursor-default transition-colors"
                >
                  Next →
                </button>
              </div>
            </div>

            <div className="flex-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4 sm:p-6 flex items-start justify-center overflow-y-auto">
              {notesToPrint.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)] text-center max-w-xs">
                  No cards match the selected print scope. Choose a different scope on the left.
                </p>
              ) : options.format === 'sheet-4up' ? (
                <div
                  className={`w-full bg-white p-3.5 sm:p-4 rounded-sm shadow-sm border border-[var(--border)] flex flex-col justify-center overflow-hidden ${
                    options.orientation === 'landscape'
                      ? 'aspect-[11/8.5] max-w-[540px]'
                      : 'aspect-[8.5/11] max-w-[390px]'
                  }`}
                >
                  <div
                    className={`w-full bg-white p-4 sm:p-6 grid gap-4 overflow-hidden box-border shadow-xs ${
                      options.orientation === 'landscape'
                        ? 'max-w-[880px] aspect-[11/8.5] grid-cols-2 grid-rows-1'
                        : 'max-w-[680px] aspect-[8.5/11] grid-cols-1 grid-rows-2'
                    }`}
                  >
                    {previewCards.map((entry) =>
                      entry.kind === 'sketch' ? (
                        <PrintSketchCardItem
                          key={`${entry.note.id}-s${entry.sketchIndex + 1}`}
                          note={entry.note}
                          sketch={entry.sketch}
                          sketchIndex={entry.sketchIndex}
                          options={options}
                          isPreview
                        />
                      ) : (
                        <PrintCardItem
                          key={`${entry.note.id}-p${entry.pageIndex + 1}`}
                          note={entry.note}
                          allNotes={allNotes}
                          notesMap={notesMap}
                          options={options}
                          isPreview
                          pageContent={entry.pageContent}
                          pageIndex={entry.pageIndex}
                          totalPages={entry.totalPages}
                        />
                      )
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className={`w-full bg-white rounded-sm shadow-sm overflow-hidden ${
                    options.format === 'card-3x5'
                      ? options.orientation === 'landscape'
                        ? 'aspect-[5/3] max-w-[460px]'
                        : 'aspect-[3/5] max-w-[300px]'
                      : options.orientation === 'landscape'
                      ? 'aspect-[3/2] max-w-[460px]'
                      : 'aspect-[2/3] max-w-[320px]'
                  }`}
                >
                  {previewCards.map((entry) =>
                    entry.kind === 'sketch' ? (
                      <PrintSketchCardItem
                        key={`${entry.note.id}-s${entry.sketchIndex + 1}`}
                        note={entry.note}
                        sketch={entry.sketch}
                        sketchIndex={entry.sketchIndex}
                        options={options}
                        isPreview
                      />
                    ) : (
                      <PrintCardItem
                        key={`${entry.note.id}-p${entry.pageIndex + 1}`}
                        note={entry.note}
                        allNotes={allNotes}
                        notesMap={notesMap}
                        options={options}
                        isPreview
                        pageContent={entry.pageContent}
                        pageIndex={entry.pageIndex}
                        totalPages={entry.totalPages}
                      />
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="px-5 sm:px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--border)]/70 bg-[var(--surface-muted)]/55 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-sm text-[var(--text-secondary)] hidden sm:inline">
            Always prints in crisp black &amp; white regardless of on-screen theme.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={notesToPrint.length === 0}
              onClick={onExecutePrint}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-medium theme-cta disabled:opacity-45 rounded-full shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <IconPrinter className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              <span>Print / Save as PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
