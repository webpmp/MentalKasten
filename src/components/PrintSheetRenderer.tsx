import React, { useMemo } from 'react';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconLink,
  IconStack2,
} from '@tabler/icons-react';
import { getBacklinks } from '../lib/zettel';
import { LinkRelationship, Note, PrintOptions } from '../types/note';
import { MarkdownView } from './MarkdownView';

interface PrintCardItemProps {
  note: Note;
  allNotes: Note[];
  notesMap: Map<string, Note>;
  options: PrintOptions;
  isPreview?: boolean;
}

const PRINT_REL_ICON: Record<
  LinkRelationship,
  React.ComponentType<{
    className?: string;
    style?: React.CSSProperties;
    stroke?: number;
  }>
> = {
  structure: IconStack2,
  related: IconLink,
  supports: IconCircleCheck,
  disagrees: IconAlertTriangle,
};

function formatContentForPrint(content: string, notesMap: Map<string, Note>): string {
  if (!content) return '';
  return content.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, rawTarget, rawAlias) => {
    const target = String(rawTarget ?? '').trim();
    const alias = rawAlias ? String(rawAlias).trim() : '';
    const byId = notesMap.get(target);
    if (byId) {
      return `${alias || byId.title || target} (${byId.id})`;
    }
    const lower = target.toLowerCase();
    for (const n of notesMap.values()) {
      if ((n.title ?? '').toLowerCase() === lower) {
        return `${alias || n.title} (${n.id})`;
      }
    }
    return alias || target;
  });
}

export const PrintCardItem: React.FC<PrintCardItemProps> = ({
  note,
  allNotes,
  notesMap,
  options,
  isPreview = false,
}) => {
  const backlinks = useMemo(
    () => (options.showLinks ? getBacklinks(note.id, allNotes) : []),
    [note.id, allNotes, options.showLinks]
  );

  const isStructureNote = useMemo(() => {
    const hasTitleMarker = /\(structure note\)/i.test(note.title ?? '');
    const hasStructureTag = (note.tags ?? []).some((t) => t.toLowerCase() === 'structure');
    const hasStructureLink = note.links.some((l) => l.relationship === 'structure');
    return hasTitleMarker || hasStructureTag || hasStructureLink;
  }, [note.title, note.tags, note.links]);

  const printedTitle = useMemo(
    () => (note.title ?? '').replace(/\s*\(Structure Note\)\s*/gi, '').trim() || note.title,
    [note.title]
  );

  const printedContent = useMemo(
    () => formatContentForPrint(note.content, notesMap),
    [note.content, notesMap]
  );

  const groupedLinks = useMemo(() => {
    const map: Record<LinkRelationship, string[]> = {
      structure: [],
      related: [],
      supports: [],
      disagrees: [],
    };
    const seen = new Set<string>();
    for (const l of note.links) {
      const key = `${l.relationship}:${l.targetId}`;
      if (!seen.has(key)) {
        seen.add(key);
        map[l.relationship].push(l.targetId);
      }
    }
    for (const b of backlinks) {
      const key = `${b.relationship}:${b.sourceNote.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        map[b.relationship].push(b.sourceNote.id);
      }
    }
    return map;
  }, [note.links, backlinks]);

  const isSingleCard = options.format !== 'sheet-4up';
  const isLandscape = options.orientation === 'landscape';
  const cropClass = options.showCropMarks ? 'with-crop-marks' : '';

  const previewBorder = isSingleCard
    ? 'border-0 shadow-sm'
    : options.showCropMarks
    ? 'border border-dashed border-[#666]'
    : 'border border-[#e5e5e5]';

  const is3x5 = options.format === 'card-3x5';

  const cardAspectClass =
    options.format === 'card-3x5'
      ? isLandscape
        ? 'aspect-[5/3]'
        : 'aspect-[3/5]'
      : options.format === 'card-4x6'
      ? isLandscape
        ? 'aspect-[3/2]'
        : 'aspect-[2/3]'
      : isLandscape
      ? 'aspect-[3/2]'
      : 'aspect-[3/4]';

  const orientationPrintClass = isLandscape ? 'is-landscape' : 'is-portrait';
  const formatPrintClass =
    options.format === 'card-3x5'
      ? 'is-3x5'
      : options.format === 'card-4x6'
      ? 'is-4x6'
      : 'is-4up';

  const cardInner = (
    <>
      {/* Top Header + Body */}
      <div
        className={`${
          isPreview && !isSingleCard ? 'space-y-1' : 'space-y-2'
        } flex-1 min-h-0 pb-3 overflow-hidden`}
      >
        {/* Minimal Print Header: ID left, optional Structure icon right */}
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111]">
          <span
            className={`font-mono font-bold text-[#111] tabular-nums truncate ${
              isPreview
                ? isSingleCard
                  ? 'text-[10.5px]'
                  : 'text-[9.5px]'
                : 'text-[10.5pt]'
            }`}
          >
            {note.id}
          </span>
          {isStructureNote && (
            <IconStack2
              className="w-[15px] h-[15px] text-[#222] shrink-0"
              stroke={1.75}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Title */}
        <h3
          className={`font-serif font-semibold text-[#111] leading-snug ${
            isPreview
              ? isSingleCard
                ? 'text-[13px]'
                : 'text-[10.5px] line-clamp-2'
              : 'text-[12pt]'
          }`}
        >
          {printedTitle}
        </h3>

        {/* Optional Source Citation */}
        {options.showSource && note.source && (
          <p
            className={`font-mono text-[#222] leading-snug truncate ${
              isPreview
                ? isSingleCard
                  ? 'text-[9px]'
                  : 'text-[8px]'
                : 'text-[8.5pt]'
            }`}
          >
            Source: {note.source}
          </p>
        )}

        {/* Rendered Markdown Prose — strict high-contrast monochrome overrides */}
        <div
          className={
            isPreview
              ? is3x5 || !isSingleCard
                ? 'text-[9.5px] leading-[1.32] text-[#111] [&_*]:!text-[9.5px] [&_*]:!leading-[1.32] [&_*]:!text-[#111] [&_h2]:!text-[10.5px] [&_h3]:!text-[10px] [&_p]:!my-0.5 [&_ul]:!my-0.5 [&_ol]:!my-0.5 [&_li]:!my-0.5 [&_blockquote]:!my-0.5 [&_blockquote]:!py-0.5 [&_blockquote]:!bg-white [&_blockquote]:!border-[#111] [&_code]:!bg-white [&_code]:!border [&_code]:!border-[#222] [&_a]:!no-underline [&_button]:!bg-transparent [&_button]:!border-0 [&_button]:!px-0 [&_button]:!no-underline [&_button]:!text-[#111] [&_button]:!font-semibold'
                : 'text-[10px] leading-[1.35] text-[#111] [&_*]:!text-[10px] [&_*]:!leading-[1.35] [&_*]:!text-[#111] [&_h2]:!text-[11px] [&_h3]:!text-[10.5px] [&_p]:!my-1 [&_ul]:!my-1 [&_ol]:!my-1 [&_li]:!my-0.5 [&_blockquote]:!my-1 [&_blockquote]:!py-1 [&_blockquote]:!bg-white [&_blockquote]:!border-[#111] [&_code]:!bg-white [&_code]:!border [&_code]:!border-[#222] [&_a]:!no-underline [&_button]:!bg-transparent [&_button]:!border-0 [&_button]:!px-0 [&_button]:!no-underline [&_button]:!text-[#111] [&_button]:!font-semibold'
              : 'text-[10pt] leading-[1.48] text-[#111] [&_*]:!text-[10pt] [&_*]:!leading-[1.48] [&_*]:!text-[#111] [&_h2]:!text-[11pt] [&_h3]:!text-[10.5pt] [&_p]:!my-1.5 [&_ul]:!my-1.5 [&_ol]:!my-1.5 [&_blockquote]:!my-1.5 [&_blockquote]:!py-1 [&_blockquote]:!bg-white [&_blockquote]:!border-[#111] [&_code]:!bg-white [&_code]:!border [&_code]:!border-[#222] [&_a]:!no-underline [&_button]:!bg-transparent [&_button]:!border-0 [&_button]:!px-0 [&_button]:!no-underline [&_button]:!text-[#111] [&_button]:!font-semibold'
          }
        >
          <MarkdownView
            content={printedContent}
            notesMap={notesMap}
            sketches={note.sketches}
          />
        </div>
      </div>

      {/* Print-only cross-reference for companion sketch card(s) */}
      {options.showAttachment && note.sketches && note.sketches.length > 0 && (
        <div
          className={`mt-1 pt-0.5 font-mono text-[#222] shrink-0 ${
            isPreview
              ? isSingleCard
                ? 'text-[8.5px]'
                : 'text-[7.5px]'
              : 'text-[8pt]'
          }`}
        >
          {note.sketches.length === 1
            ? `See attached sketch: ${note.id} · S1`
            : `See attached sketches: ${note.id} · S1–S${note.sketches.length}`}
        </div>
      )}

      {/* Compact Footer: Grouped Tabler icons + comma-separated IDs (no hashtags) */}
      {options.showLinks && (note.links.length > 0 || backlinks.length > 0) && (
        <div
          className={`shrink-0 static mt-auto pt-2 border-t border-[#111] flex flex-wrap items-center gap-x-4 gap-y-1 text-[#222] ${
            isPreview
              ? isSingleCard
                ? 'text-[10px]'
                : 'text-[8.5px]'
              : 'text-[8.5pt]'
          }`}
        >
          {(['structure', 'related', 'supports', 'disagrees'] as LinkRelationship[]).map(
            (rel) => {
              const ids = groupedLinks[rel];
              if (ids.length === 0) return null;
              const Icon = PRINT_REL_ICON[rel];
              return (
                <span key={rel} className="inline-flex items-center gap-1.5 font-mono text-[#111]">
                  <Icon
                    className="w-[13.5px] h-[13.5px] text-[#222] shrink-0"
                    stroke={1.75}
                    aria-hidden="true"
                  />
                  <span>{ids.join(', ')}</span>
                </span>
              );
            }
          )}
        </div>
      )}
    </>
  );

  if (isPreview) {
    return (
      <article
        className={`relative bg-white text-black ${previewBorder} ${
          isSingleCard ? `${cardAspectClass} w-full` : 'h-full min-h-0 w-full'
        } ${
          is3x5
            ? isLandscape
              ? 'max-w-[500px]'
              : 'max-w-[300px]'
            : isSingleCard
            ? isLandscape
              ? 'max-w-[600px]'
              : 'max-w-[400px]'
            : ''
        } overflow-hidden rounded-none`}
      >
        <div
          className={`absolute inset-0 flex flex-col justify-between overflow-hidden ${
            is3x5 ? 'px-3.5 py-3' : !isSingleCard ? 'p-2.5' : 'p-3.5 sm:p-4'
          }`}
        >
          {cardInner}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`print-index-card ${
        isSingleCard ? 'print-index-card-single' : 'print-index-card-4up'
      } ${orientationPrintClass} ${formatPrintClass} ${cardAspectClass} ${cropClass} ${
        !isSingleCard && !options.showCropMarks ? '!border-0' : ''
      }`}
    >
      {cardInner}
    </article>
  );
};

interface PrintSheetPortalProps {
  notesToPrint: Note[];
  allNotes: Note[];
  options: PrintOptions;
}

/**
 * Hidden on screen, rendered cleanly on paper / Save-as-PDF via @media print.
 * Injects the exact @page dimensions matching the selected card/sheet format.
 */
export const PrintSheetPortal: React.FC<PrintSheetPortalProps> = ({
  notesToPrint,
  allNotes,
  options,
}) => {
  const notesMap = useMemo(
    () => new Map(allNotes.map((n) => [n.id, n])),
    [allNotes]
  );

  const isLandscape = options.orientation === 'landscape';
  const pageCss =
    options.format === 'card-4x6'
      ? isLandscape
        ? '@page { size: 6in 4in; margin: 0.2in; }'
        : '@page { size: 4in 6in; margin: 0.2in; }'
      : options.format === 'card-3x5'
      ? isLandscape
        ? '@page { size: 5in 3in; margin: 0.16in; }'
        : '@page { size: 3in 5in; margin: 0.16in; }'
      : isLandscape
      ? '@page { size: landscape; margin: 0.5in; }'
      : '@page { size: portrait; margin: 0.5in; }';

  return (
    <div className="print-only-portal" aria-hidden="true">
      <style>{pageCss}</style>
      <div
        className={
          options.format === 'sheet-4up'
            ? `print-sheet-4up ${isLandscape ? 'is-landscape' : ''}`
            : 'print-single-stack'
        }
      >
        {notesToPrint.map((note) => (
          <React.Fragment key={note.id}>
            <PrintCardItem
              note={note}
              allNotes={allNotes}
              notesMap={notesMap}
              options={options}
            />
            {options.showAttachment &&
              note.sketches?.map((sketch, idx) => {
                const isSingleCard = options.format !== 'sheet-4up';
                const orientationPrintClass = isLandscape ? 'is-landscape' : 'is-portrait';
                const formatPrintClass =
                  options.format === 'card-3x5'
                    ? 'is-3x5'
                    : options.format === 'card-4x6'
                    ? 'is-4x6'
                    : 'is-4up';
                const cardAspectClass =
                  options.format === 'card-3x5'
                    ? isLandscape
                      ? 'aspect-[5/3]'
                      : 'aspect-[3/5]'
                    : options.format === 'card-4x6'
                    ? isLandscape
                      ? 'aspect-[3/2]'
                      : 'aspect-[2/3]'
                    : isLandscape
                    ? 'aspect-[3/2]'
                    : 'aspect-[3/4]';
                const cropClass = options.showCropMarks ? 'with-crop-marks' : '';
                return (
                  <article
                    key={`${note.id}-sketch-${sketch.id}`}
                    className={`print-index-card ${
                      isSingleCard ? 'print-index-card-single' : 'print-index-card-4up'
                    } ${orientationPrintClass} ${formatPrintClass} ${cardAspectClass} ${cropClass}`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111] shrink-0">
                      <span className="font-mono font-bold text-[#111] tabular-nums text-[10.5pt]">
                        {note.id} · S{idx + 1}
                      </span>
                      <span className="font-serif text-[9pt] text-[#222] truncate max-w-[60%]">
                        {(note.title ?? '').replace(/\s*\(Structure Note\)\s*/gi, '').trim() ||
                          note.title}
                      </span>
                    </div>

                    <div className="flex-1 min-h-0 flex items-center justify-center p-2">
                      <img
                        src={sketch.dataUrl}
                        alt={`Sketch ${idx + 1} for ${note.id}`}
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>

                    <div className="mt-1 pt-1 border-t border-[#111] font-mono text-[8pt] text-[#222] shrink-0">
                      Sketch attachment for Note {note.id}
                    </div>
                  </article>
                );
              })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
