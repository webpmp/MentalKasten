import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { IconBrush, IconX, IconZoomIn } from '@tabler/icons-react';
import { NoteSketch } from '../types/note';

interface SketchGalleryProps {
  sketches?: NoteSketch[];
  /** Legacy single attachment string supported seamlessly alongside sketches[] */
  legacyAttachment?: string;
  noteTitle?: string;
  editable?: boolean;
  compact?: boolean;
  onRemoveSketch?: (sketchId: string) => void;
  onRemoveLegacyAttachment?: () => void;
}

interface GalleryItem {
  key: string;
  dataUrl: string;
  label: string;
  isLegacy: boolean;
  sketchId?: string;
}

export const SketchGallery: React.FC<SketchGalleryProps> = ({
  sketches,
  legacyAttachment,
  noteTitle,
  editable = false,
  compact = false,
  onRemoveSketch,
  onRemoveLegacyAttachment,
}) => {
  const [zoomedItem, setZoomedItem] = useState<GalleryItem | null>(null);

  const items: GalleryItem[] = [];
  if (legacyAttachment) {
    items.push({
      key: 'legacy-attachment',
      dataUrl: legacyAttachment,
      label: noteTitle ? `Sketch — ${noteTitle}` : 'Handwritten sketch',
      isLegacy: true,
    });
  }
  if (sketches && sketches.length > 0) {
    sketches.forEach((sk, idx) => {
      items.push({
        key: sk.id,
        dataUrl: sk.dataUrl,
        label:
          sketches.length > 1
            ? `Sketch ${idx + 1}${noteTitle ? ` — ${noteTitle}` : ''}`
            : noteTitle
            ? `Sketch — ${noteTitle}`
            : 'Sketch',
        isLegacy: false,
        sketchId: sk.id,
      });
    });
  }

  // Close zoom lightbox on Escape (capture phase so parent sheets stay open)
  useEffect(() => {
    if (!zoomedItem) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setZoomedItem(null);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [zoomedItem]);

  if (items.length === 0) return null;

  const lightboxPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {zoomedItem && (
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-8 no-print"
                role="dialog"
                aria-modal="true"
                aria-label={zoomedItem.label}
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <motion.div
                  key="sketch-zoom-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setZoomedItem(null)}
                  className="absolute inset-0 bg-black/55 backdrop-blur-sm"
                  aria-hidden="true"
                />

                <motion.div
                  key="sketch-zoom-card"
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="relative z-10 w-full max-w-4xl max-h-[88dvh] flex flex-col rounded-3xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_28px_72px_-16px_rgba(0,0,0,0.38)] overflow-hidden"
                >
                  <div className="px-5 py-3 border-b border-[var(--border)]/60 flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2 min-w-0 text-sm font-medium text-[var(--text-primary)]">
                      <IconBrush
                        className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                        stroke={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{zoomedItem.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setZoomedItem(null)}
                      aria-label="Close sketch preview"
                      className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
                    >
                      <IconX className="w-5 h-5" stroke={1.75} />
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-auto paper-scroll p-5 sm:p-8 flex items-center justify-center bg-[var(--canvas)]">
                    <img
                      src={zoomedItem.dataUrl}
                      alt={zoomedItem.label}
                      className="max-w-full max-h-[70dvh] object-contain select-none"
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
    <>
      <div
        data-sketch-gallery="true"
        className={
          compact
            ? 'shrink-0 mt-2.5 flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5'
            : 'shrink-0 mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3'
        }
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') e.stopPropagation();
        }}
      >
        {items.map((item) => (
          <div
            key={item.key}
            className={`group relative rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/35 hover:border-[var(--border-strong)] transition-colors overflow-hidden ${
              compact ? 'shrink-0 w-32 h-16 p-2' : 'w-full'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomedItem(item);
              }}
              aria-label={`Zoom ${item.label}`}
              className={`w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--text-primary)]/25 ${
                compact ? 'p-2' : 'p-3.5 min-h-[120px]'
              }`}
            >
              <img
                src={item.dataUrl}
                alt={item.label}
                className={`object-contain select-none ${
                  compact ? 'max-h-12 max-w-full' : 'max-h-48 max-w-full'
                }`}
              />

              {/* Subtle Tap-to-Zoom Indicator */}
              <span
                className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--surface)]/85 backdrop-blur-xs border border-[var(--border)]/70 text-[11px] font-medium text-[var(--text-secondary)] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                aria-hidden="true"
              >
                <IconZoomIn className="w-3 h-3" stroke={1.75} />
                <span>Zoom</span>
              </span>
            </button>

            {/* Subtle × Remove Button in Edit Mode */}
            {editable && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (item.isLegacy) {
                    onRemoveLegacyAttachment?.();
                  } else if (item.sketchId) {
                    onRemoveSketch?.(item.sketchId);
                  }
                }}
                aria-label={`Remove ${item.label}`}
                title="Remove sketch"
                className="absolute top-1 right-1 w-9 h-9 min-h-[44px] min-w-[44px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--danger-fg)] transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-full bg-[var(--surface)]/90 border border-[var(--border)]/80 hover:bg-[var(--danger-bg)] hover:border-[var(--danger-border)] shadow-2xs inline-flex items-center justify-center">
                  <IconX className="w-3.5 h-3.5" stroke={1.75} />
                </span>
              </button>
            )}
          </div>
        ))}
      </div>

      {lightboxPortal}
    </>
  );
};
