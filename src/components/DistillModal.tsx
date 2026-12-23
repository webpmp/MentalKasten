import React, { useEffect, useRef, useState } from 'react';
import {
  IconArrowRight,
  IconBook,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import {
  generateNoteId,
  NOTE_TYPE_META,
  RELATIONSHIP_META,
} from '../lib/zettel';
import { CardIdSettings, LinkRelationship, Note } from '../types/note';
import { MarkdownView } from './MarkdownView';
import { NoteTypeIcon } from './NoteTypeIcon';

interface DistillModalProps {
  sourceNote: Note | null;
  allNotes: Note[];
  idSettings?: CardIdSettings;
  onClose: () => void;
  onCompleteDistill: (params: {
    newPermanentNote: Note;
    archiveSourceId: string | null;
  }) => void;
}

export const DistillModal: React.FC<DistillModalProps> = ({
  sourceNote,
  allNotes,
  idSettings,
  onClose,
  onCompleteDistill,
}) => {
  const [permanentId, setPermanentId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [linkRel, setLinkRel] = useState<LinkRelationship>('supports');
  const [archiveSource, setArchiveSource] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!sourceNote) return;
    const linkedPermanent = sourceNote.links.find((l) => {
      const target = allNotes.find((n) => n.id === l.targetId);
      return target?.type === 'permanent';
    });

    setPermanentId(
      generateNoteId('permanent', allNotes, linkedPermanent?.targetId, idSettings)
    );
    setTitle('');
    setContent('');
    setTagsRaw(sourceNote.tags.filter((t) => t !== 'inbox').join(', '));
    setLinkRel(sourceNote.type === 'literature' ? 'supports' : 'related');
    setArchiveSource(sourceNote.type === 'fleeting');
    setErrorMsg(null);

    requestAnimationFrame(() => titleRef.current?.focus());
  }, [sourceNote, allNotes, idSettings]);

  useEffect(() => {
    if (!sourceNote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sourceNote, onClose]);

  if (!sourceNote) return null;

  const sourceMeta = NOTE_TYPE_META[sourceNote.type];
  const permMeta = NOTE_TYPE_META.permanent;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedId =
      permanentId.trim() ||
      generateNoteId('permanent', allNotes, undefined, idSettings);
    if (allNotes.some((n) => n.id === cleanedId)) {
      setErrorMsg(`ID "${cleanedId}" is already in use. Choose another card ID.`);
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Write a clear, standalone title for the permanent note.');
      titleRef.current?.focus();
      return;
    }

    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-'))
      .filter(Boolean);

    const now = Date.now();
    const newPermanentNote: Note = {
      id: cleanedId,
      type: 'permanent',
      title: title.trim(),
      content: content.trim(),
      tags: Array.from(new Set(tags)),
      links: [{ targetId: sourceNote.id, relationship: linkRel }],
      createdAt: now,
      updatedAt: now,
      status: 'active',
    };

    onCompleteDistill({
      newPermanentNote,
      archiveSourceId: archiveSource ? sourceNote.id : null,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distill-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[1040px] rounded-2xl bg-[var(--canvas)] border border-[var(--border)] shadow-[0_28px_72px_-12px_rgba(0,0,0,0.25)] overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full border badge-permanent flex items-center justify-center shrink-0">
              <IconSparkles className="w-4 h-4" stroke={1.75} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="distill-modal-heading"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Distill to Permanent Note
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Rewrite the raw capture in your own words as an atomic permanent slip.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close distill modal"
          >
            <IconX className="w-5 h-5" stroke={1.75} />
          </button>
        </div>

        {/* Side-by-Side Cards */}
        <form onSubmit={handleSubmit}>
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            {/* LEFT: Original Source Card */}
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] flex flex-col overflow-hidden shadow-xs">
              <div className="px-6 py-3.5 border-b border-[var(--border)]/70 flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-xs bg-[var(--surface-muted)] text-[var(--text-secondary)] px-2 py-0.5 rounded-md">
                    {sourceNote.id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${sourceMeta.badgeClass}`}
                  >
                    <NoteTypeIcon
                      type={sourceNote.type}
                      className="w-3.5 h-3.5"
                      inheritColor
                    />
                    <span>Original {sourceMeta.label}</span>
                  </span>
                </div>
                <span className="text-xs text-[var(--text-muted)]">Reference</span>
              </div>

              <div className="p-6 flex-1 space-y-3.5">
                <h3 className="font-serif text-xl font-medium tracking-tight text-[var(--text-primary)] leading-snug">
                  {sourceNote.title}
                </h3>

                {sourceNote.source && (
                  <div className="flex items-center gap-2 text-sm italic text-[var(--text-secondary)] pb-2 border-b border-[var(--border)]/50">
                    <IconBook className="w-4 h-4 text-[var(--text-muted)] shrink-0" stroke={1.75} aria-hidden="true" />
                    <span>{sourceNote.source}</span>
                  </div>
                )}

                <div className="max-h-[290px] overflow-y-auto paper-scroll pr-1">
                  <MarkdownView content={sourceNote.content} />
                </div>

                {sourceNote.tags.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border)]/70 flex flex-wrap gap-2 text-sm text-[var(--text-secondary)]">
                    {sourceNote.tags.map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Fresh Blank Permanent Card */}
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_12px_40px_-12px_rgba(0,0,0,0.08)] flex flex-col overflow-hidden">
              <div className="px-6 py-3 border-b border-[var(--border)]/70 flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <label htmlFor="distill-perm-id" className="text-[var(--text-secondary)] font-medium">
                    ID
                  </label>
                  <input
                    id="distill-perm-id"
                    type="text"
                    value={permanentId}
                    onChange={(e) => {
                      setPermanentId(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-28 font-mono tabular-nums text-sm font-medium text-[var(--text-primary)] bg-[var(--surface-muted)] border border-transparent focus:bg-[var(--surface)] focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--text-primary)]/10 rounded-xl px-2.5 min-h-[44px] focus:outline-none"
                  />
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${permMeta.badgeClass}`}
                >
                  <NoteTypeIcon
                    type="permanent"
                    className="w-3.5 h-3.5"
                    inheritColor
                  />
                  <span>New Permanent</span>
                </span>
              </div>

              <div className="p-6 flex-1 flex flex-col space-y-3.5">
                <input
                  ref={titleRef}
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="Distilled atomic idea in your own words..."
                  className="w-full bg-transparent font-serif text-xl font-medium tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/70 focus:outline-none pb-2 border-b border-[var(--border)]/70"
                />

                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={8}
                  placeholder={`Explain this idea clearly to your future self without needing to re-read ${sourceNote.id}...`}
                  className="w-full flex-1 bg-transparent resize-none text-base leading-relaxed text-[var(--text-primary)]/90 placeholder:text-[var(--text-muted)] focus:outline-none paper-scroll"
                />

                <div className="pt-3 border-t border-[var(--border)]/70 space-y-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="distill-tags"
                      className="text-[var(--text-secondary)] font-medium shrink-0"
                    >
                      Tags
                    </label>
                    <input
                      id="distill-tags"
                      type="text"
                      value={tagsRaw}
                      onChange={(e) => setTagsRaw(e.target.value)}
                      placeholder="comma-separated tags"
                      className="flex-1 bg-[var(--surface-muted)]/60 border border-[var(--border)] rounded-xl px-3 min-h-[44px] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                    <span>Auto-link to</span>
                    <span className="font-mono tabular-nums text-xs bg-[var(--surface-muted)] text-[var(--text-primary)] px-2 py-1 rounded">
                      {sourceNote.id}
                    </span>
                    <span>as</span>
                    <select
                      aria-label="Auto-link relationship"
                      value={linkRel}
                      onChange={(e) => setLinkRel(e.target.value as LinkRelationship)}
                      className="bg-[var(--surface-muted)]/60 border border-[var(--border)] rounded-xl px-3 min-h-[44px] text-sm font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10"
                    >
                      {(
                        ['supports', 'related', 'disagrees', 'structure'] as LinkRelationship[]
                      ).map((rel) => (
                        <option key={rel} value={rel}>
                          {RELATIONSHIP_META[rel].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-sm font-medium" style={{ color: 'var(--danger-fg)' }}>
                    {errorMsg}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2.5 text-sm text-[var(--text-secondary)] cursor-pointer select-none min-h-[44px]">
              <input
                type="checkbox"
                checked={archiveSource}
                onChange={(e) => setArchiveSource(e.target.checked)}
                className="w-4 h-4 rounded border-[var(--border-strong)]"
                style={{ accentColor: 'var(--cta-bg)' }}
              />
              <span>
                Archive original {sourceNote.type} note ({sourceNote.id}) after distilling
              </span>
            </label>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Create Permanent Note</span>
                <IconArrowRight className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
