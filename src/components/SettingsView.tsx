import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconArrowsExchange,
  IconCheck,
  IconHash,
  IconPalette,
  IconPencil,
  IconSearch,
  IconTag,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { THEME_OPTIONS, ThemeId } from '../lib/theme';
import {
  formatCardIdFormatLabel,
  generateFolgezettelId,
  generateNoteId,
  generateSequentialId,
  generateTimestampId,
  normalizeTag,
  sanitizeIdPrefix,
} from '../lib/zettel';
import { CardIdFormat, CardIdSettings, Note } from '../types/note';

interface SettingsViewProps {
  notes: Note[];
  idSettings: CardIdSettings;
  activeTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onUpdateIdSettings: (next: CardIdSettings) => void;
  onMigrateExistingIds: (settings: CardIdSettings) => void;
  onRenameTag: (oldTag: string, newTag: string) => void;
  onDeleteTag: (tag: string) => void;
  onBack: () => void;
}

type TagSortMode = 'alpha' | 'count';

interface TagSummary {
  name: string;
  count: number;
}

const PREFIX_EXAMPLES = ['A', 'MK-', 'N', 'Z-'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  notes,
  idSettings,
  activeTheme,
  onSelectTheme,
  onUpdateIdSettings,
  onMigrateExistingIds,
  onRenameTag,
  onDeleteTag,
  onBack,
}) => {
  const [migrationPromptOpen, setMigrationPromptOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const [tagSort, setTagSort] = useState<TagSortMode>('alpha');
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteTag, setConfirmDeleteTag] = useState<string | null>(null);

  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingTag) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [editingTag]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (editingTag) {
        e.preventDefault();
        setEditingTag(null);
        setRenameDraft('');
      } else if (confirmDeleteTag) {
        e.preventDefault();
        setConfirmDeleteTag(null);
      } else {
        e.preventDefault();
        onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTag, confirmDeleteTag, onBack]);

  // Live preview of the next generated card ID under current settings
  const livePreviewId = useMemo(
    () => generateNoteId('permanent', notes, undefined, idSettings),
    [notes, idSettings]
  );

  // Per-option live examples so each radio card reflects the actual vault
  const formatOptions = useMemo<
    Array<{
      value: CardIdFormat;
      title: string;
      pattern: string;
      description: string;
      sample: string;
    }>
  >(() => {
    const effectivePrefix = sanitizeIdPrefix(idSettings.prefix) || 'A';
    return [
      {
        value: 'timestamp',
        title: 'Timestamp',
        pattern: 'YYYYMMDDHHMM',
        description: 'Chronological date and minute stamp for effortless capture',
        sample: generateTimestampId(notes),
      },
      {
        value: 'sequential',
        title: 'Sequential',
        pattern: '0001',
        description: 'Zero-padded 4-digit counter that increments automatically',
        sample: generateSequentialId(notes, '', idSettings.digits || 4),
      },
      {
        value: 'prefixed',
        title: 'Prefixed Sequential',
        pattern: `${effectivePrefix}0001`,
        description: 'Custom short prefix paired with a zero-padded counter',
        sample: generateSequentialId(notes, effectivePrefix, idSettings.digits || 4),
      },
      {
        value: 'folgezettel',
        title: 'Folgezettel',
        pattern: '1, 1a, 1a1',
        description: 'Classic Luhmann branching alphanumeric sequence',
        sample: generateFolgezettelId(notes),
      },
    ];
  }, [notes, idSettings.prefix, idSettings.digits]);

  // Aggregate unique tags across all notes (active & archived)
  const allTags = useMemo<TagSummary[]>(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      const uniqueOnNote = new Set(note.tags);
      for (const tag of uniqueOnNote) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [notes]);

  const allTagNameSet = useMemo(
    () => new Set(allTags.map((t) => t.name)),
    [allTags]
  );

  const visibleTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase().replace(/^#/, '');
    const filtered = q
      ? allTags.filter((t) => t.name.toLowerCase().includes(q))
      : allTags;

    return [...filtered].sort((a, b) => {
      if (tagSort === 'count') {
        if (b.count !== a.count) return b.count - a.count;
      }
      return a.name.localeCompare(b.name);
    });
  }, [allTags, tagSearch, tagSort]);

  const handleSelectFormat = (format: CardIdFormat) => {
    const changed = format !== idSettings.format;
    onUpdateIdSettings({
      ...idSettings,
      format,
    });
    if (changed && notes.length > 0) {
      setMigrationPromptOpen(true);
    }
  };

  const handlePrefixChange = (raw: string) => {
    onUpdateIdSettings({
      ...idSettings,
      prefix: sanitizeIdPrefix(raw),
    });
  };

  const startRename = (tag: string) => {
    setConfirmDeleteTag(null);
    setEditingTag(tag);
    setRenameDraft(tag);
  };

  const cancelRename = () => {
    setEditingTag(null);
    setRenameDraft('');
  };

  const commitRename = (oldTag: string) => {
    const cleaned = normalizeTag(renameDraft);
    if (!cleaned || cleaned === oldTag) {
      cancelRename();
      return;
    }
    onRenameTag(oldTag, cleaned);
    cancelRename();
  };

  const normalizedDraft = normalizeTag(renameDraft);
  const willMergeOnRename =
    Boolean(editingTag) &&
    Boolean(normalizedDraft) &&
    normalizedDraft !== editingTag &&
    allTagNameSet.has(normalizedDraft);

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-28 md:pb-16 space-y-8">
      {/* Clean Editorial Heading */}
      <header className="space-y-1">
        <h1 className="font-serif text-2xl sm:text-[28px] font-medium tracking-tight text-[var(--text-primary)] leading-tight">
          Settings
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Workspace appearance, card numbering rules, and vault-wide tag organization.
        </p>
      </header>

      {/* Section 0: Appearance */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xs overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border)]/70 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)]/70 flex items-center justify-center text-[var(--text-secondary)] shrink-0">
            <IconPalette className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </div>
          <div>
            <h2
              id="settings-appearance-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Appearance
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Color palette and surface contrast across the workspace
            </p>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            role="radiogroup"
            aria-label="Select application theme"
          >
            {THEME_OPTIONS.map((theme) => {
              const isSelected = activeTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onSelectTheme(theme.id)}
                  className={`relative text-left rounded-xl p-3 border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-bg)] ${
                    isSelected
                      ? 'bg-[var(--surface)] border-[var(--cta-bg)] ring-2 ring-[var(--cta-bg)]/20 shadow-xs'
                      : 'bg-[var(--surface-muted)]/55 border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-full border border-black/10"
                        style={{ backgroundColor: theme.swatches.permanent }}
                        title="Permanent"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-black/10"
                        style={{ backgroundColor: theme.swatches.literature }}
                        title="Literature"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-black/10"
                        style={{ backgroundColor: theme.swatches.fleeting }}
                        title="Fleeting"
                      />
                    </div>

                    {isSelected && (
                      <span
                        className="w-5 h-5 rounded-full theme-cta inline-flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <IconCheck className="w-3 h-3" stroke={2} />
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                    {theme.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {theme.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 1: Card ID Format */}
      <section
        aria-labelledby="settings-id-format-heading"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xs overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border)]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)]/70 flex items-center justify-center text-[var(--text-secondary)] shrink-0">
              <IconHash className="w-4 h-4" stroke={1.75} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-id-format-heading"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                Note ID Format
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Applied automatically to newly created cards
              </p>
            </div>
          </div>

          {/* Live Preview Badge */}
          <div
            className="inline-flex items-center gap-2 px-3.5 min-h-[38px] rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium text-[var(--text-secondary)]"
            aria-live="polite"
          >
            <span>Next new card →</span>
            <span className="font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)]">
              {livePreviewId}
            </span>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div
            role="radiogroup"
            aria-labelledby="settings-id-format-heading"
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          >
            {formatOptions.map((opt) => {
              const selected = idSettings.format === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectFormat(opt.value)}
                  className={`w-full min-h-[52px] text-left p-4 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                    selected
                      ? 'bg-[var(--surface-muted)]/75 border-[var(--text-primary)]/45 ring-2 ring-[var(--text-primary)]/10'
                      : 'bg-[var(--canvas)]/45 border-[var(--border)] hover:bg-[var(--surface-muted)]/45 hover:border-[var(--border-strong)]'
                  }`}
                >
                  {/* Custom calm radio circle */}
                  <span
                    className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      selected
                        ? 'border-[var(--text-primary)] bg-[var(--text-primary)]'
                        : 'border-[var(--border-strong)] bg-[var(--surface)]'
                    }`}
                    aria-hidden="true"
                  >
                    {selected && (
                      <span className="w-2 h-2 rounded-full bg-[var(--surface)]" />
                    )}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {opt.title}
                      </span>
                      <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border)]/80 text-[var(--text-secondary)] shrink-0">
                        {opt.sample}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Prefixed Sequential Customization Panel */}
          {idSettings.format === 'prefixed' && (
            <div className="rounded-xl bg-[var(--surface-muted)]/55 border border-[var(--border)] p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1.5 flex-1 max-w-xs">
                  <label
                    htmlFor="settings-id-prefix"
                    className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                  >
                    Prefix (up to 6 characters)
                  </label>
                  <input
                    id="settings-id-prefix"
                    type="text"
                    maxLength={6}
                    value={idSettings.prefix}
                    onChange={(e) => handlePrefixChange(e.target.value)}
                    placeholder="A"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] font-mono text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                  />
                </div>

                {/* Quick Prefix Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[var(--text-muted)] mr-1">
                    Examples:
                  </span>
                  {PREFIX_EXAMPLES.map((preset) => {
                    const active =
                      (sanitizeIdPrefix(idSettings.prefix) || 'A') === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handlePrefixChange(preset)}
                        className={`min-h-[38px] px-3 rounded-lg font-mono text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--surface)] border-[var(--text-primary)]/40 text-[var(--text-primary)] shadow-2xs'
                            : 'bg-[var(--surface)]/70 border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]/60 text-xs text-[var(--text-secondary)]">
                <span>Next number preview</span>
                <span className="font-mono tabular-nums text-sm font-semibold text-[var(--text-primary)]">
                  {livePreviewId}
                </span>
              </div>
            </div>
          )}

          {/* Opt-In Existing Card ID Migration Prompt */}
          {migrationPromptOpen && notes.length > 0 && (
            <div
              role="region"
              aria-live="polite"
              aria-labelledby="migrate-ids-heading"
              className="rounded-xl bg-[var(--canvas)] border border-[var(--border-strong)] p-4 sm:p-5 space-y-3.5 shadow-xs"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center text-[var(--text-primary)] shrink-0 mt-0.5">
                  <IconArrowsExchange className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h3
                    id="migrate-ids-heading"
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Migrate existing note IDs?
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
                    You switched to{' '}
                    <span className="font-medium text-[var(--text-primary)]">
                      {formatCardIdFormatLabel(idSettings)}
                    </span>
                    . Would you like to renumber existing cards to match this
                    pattern? All{' '}
                    <code className="font-mono text-xs bg-[var(--surface-muted)] px-1 py-0.5 rounded">
                      [[wiki-links]]
                    </code>{' '}
                    and connections will be updated automatically.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setMigrationPromptOpen(false)}
                  className="px-4 min-h-[44px] rounded-full text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Keep existing IDs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMigrateExistingIds(idSettings);
                    setMigrationPromptOpen(false);
                  }}
                  className="px-5 min-h-[44px] rounded-full text-sm font-medium theme-cta transition-colors cursor-pointer whitespace-nowrap"
                >
                  Migrate {notes.length} {notes.length === 1 ? 'note' : 'notes'}
                </button>
              </div>
            </div>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            New cards automatically check for collisions so every ID stays unique.
          </p>
        </div>
      </section>

      {/* Section 2: Tag Manager */}
      <section
        aria-labelledby="settings-tag-manager-heading"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xs overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border)]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)]/70 flex items-center justify-center text-[var(--text-secondary)] shrink-0">
              <IconTag className="w-4 h-4" stroke={1.75} aria-hidden="true" />
            </div>
            <div>
              <h2
                id="settings-tag-manager-heading"
                className="text-base font-semibold text-[var(--text-primary)] flex items-center gap-2"
              >
                <span>Tag Manager</span>
                <span className="font-mono tabular-nums text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                  {allTags.length}
                </span>
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Rename, merge, or remove tags across all cards in your vault
              </p>
            </div>
          </div>

          {/* Sort Segmented Toggle */}
          <div
            className="inline-flex items-center p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]/80"
            role="radiogroup"
            aria-label="Sort tags"
          >
            <button
              type="button"
              role="radio"
              aria-checked={tagSort === 'alpha'}
              onClick={() => setTagSort('alpha')}
              className={`px-3.5 min-h-[38px] text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
                tagSort === 'alpha'
                  ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              A–Z
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={tagSort === 'count'}
              onClick={() => setTagSort('count')}
              className={`px-3.5 min-h-[38px] text-xs font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
                tagSort === 'count'
                  ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Most used
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-[var(--border)]/50">
          <div className="relative flex items-center">
            <IconSearch
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none"
              stroke={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="Filter tags..."
              aria-label="Filter tags"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
            />
            {tagSearch && (
              <button
                type="button"
                onClick={() => setTagSearch('')}
                aria-label="Clear tag filter"
                className="absolute right-1.5 w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
              >
                <IconX className="w-4 h-4" stroke={1.75} />
              </button>
            )}
          </div>
        </div>

        {/* Tag Rows */}
        {visibleTags.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-1.5">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {allTags.length === 0
                ? 'No tags in your vault yet'
                : `No tags match "${tagSearch.trim()}"`}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              {allTags.length === 0
                ? 'Add tags to any card in Quick Capture or the Note Editor to manage them here.'
                : 'Try a different search term or clear the filter.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]/60">
            {visibleTags.map(({ name, count }) => {
              const isEditing = editingTag === name;
              const isConfirmingDelete = confirmDeleteTag === name;

              return (
                <li
                  key={name}
                  className="px-5 sm:px-6 py-2.5 flex flex-col gap-2"
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(name);
                      }}
                      className="space-y-2 py-1"
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <span
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[var(--text-muted)] pointer-events-none"
                            aria-hidden="true"
                          >
                            #
                          </span>
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            aria-label={`New name for tag ${name}`}
                            className="w-full min-h-[44px] pl-7 pr-3.5 rounded-xl bg-[var(--canvas)] border border-[var(--border-strong)] text-sm font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="submit"
                            disabled={!normalizedDraft}
                            className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-sm font-medium theme-cta disabled:opacity-45 cursor-pointer whitespace-nowrap"
                          >
                            <IconCheck className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                            <span>{willMergeOnRename ? 'Merge' : 'Save'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={cancelRename}
                            className="inline-flex items-center justify-center px-3 min-h-[44px] min-w-[44px] rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                            aria-label="Cancel rename"
                          >
                            <IconX className="w-4 h-4" stroke={1.75} />
                          </button>
                        </div>
                      </div>
                      {willMergeOnRename && (
                        <p className="text-xs text-[var(--text-secondary)] pl-1">
                          Matches existing{' '}
                          <span className="font-medium text-[var(--text-primary)]">
                            #{normalizedDraft}
                          </span>{' '}
                          — notes will merge and deduplicate automatically.
                        </p>
                      )}
                    </form>
                  ) : isConfirmingDelete ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 py-1">
                      <p className="text-sm text-[var(--text-primary)]">
                        Remove{' '}
                        <span className="font-semibold">#{name}</span> from{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {count}
                        </span>{' '}
                        {count === 1 ? 'note' : 'notes'}?
                      </p>
                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTag(name);
                            setConfirmDeleteTag(null);
                          }}
                          className="px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            color: 'var(--danger-fg)',
                          }}
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTag(null)}
                          className="px-3.5 min-h-[44px] rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3 min-h-[44px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                          #{name}
                        </span>
                        <span
                          className="inline-flex items-center font-mono tabular-nums text-xs text-[var(--text-muted)] shrink-0"
                          title={`Used on ${count} ${count === 1 ? 'note' : 'notes'}`}
                        >
                          · {count}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startRename(name)}
                          aria-label={`Rename tag ${name}`}
                          className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                        >
                          <IconPencil className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                          <span className="hidden sm:inline">Rename</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            cancelRename();
                            setConfirmDeleteTag(name);
                          }}
                          aria-label={`Delete tag ${name}`}
                          className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] min-w-[44px] rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--danger-fg)] hover:bg-[var(--danger-bg)]/60 transition-colors cursor-pointer"
                        >
                          <IconTrash className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                          <span className="hidden sm:inline">Delete</span>
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
