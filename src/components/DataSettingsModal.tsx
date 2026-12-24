import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCheck,
  IconDownload,
  IconFileText,
  IconPalette,
  IconPrinter,
  IconRotate,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import { buildMarkdownZipBlob } from '../lib/markdownZip';
import {
  exportWorkspaceJson,
  loadLastBackupAt,
  ParsedWorkspaceBackup,
  parseImportedWorkspaceJson,
  saveLastBackupAt,
} from '../lib/storage';
import { THEME_OPTIONS, ThemeId } from '../lib/theme';
import { AppSettings, Note, WorkbenchDraft } from '../types/note';
import { NoteTypeIcon } from './NoteTypeIcon';

interface DataSettingsModalProps {
  isOpen: boolean;
  notes: Note[];
  noteOrder: string[];
  draft: WorkbenchDraft;
  settings: AppSettings;
  activeTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onClose: () => void;
  onImportData: (
    backup: ParsedWorkspaceBackup,
    mode: 'replace' | 'merge'
  ) => { importedCount: number; skippedCount: number };
  onResetDemoData: () => void;
  onOpenPrintModal: () => void;
}

function getLocalDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateTime(value: number | string): string {
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return 'an unknown date';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DataSettingsModal: React.FC<DataSettingsModalProps> = ({
  isOpen,
  notes,
  noteOrder,
  draft,
  settings,
  activeTheme,
  onSelectTheme,
  onClose,
  onImportData,
  onResetDemoData,
  onOpenPrintModal,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => loadLastBackupAt());
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    backup: ParsedWorkspaceBackup;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmReset(false);
    setPendingRestore(null);
    setFeedback(null);
    setLastBackupAt(loadLastBackupAt());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (pendingRestore) {
          setPendingRestore(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, pendingRestore, onClose]);

  const stats = useMemo(() => {
    const active = notes.filter((n) => n.status === 'active');
    const linkCount = notes.reduce((sum, n) => sum + n.links.length, 0);
    return {
      total: notes.length,
      fleeting: active.filter((n) => n.type === 'fleeting').length,
      literature: active.filter((n) => n.type === 'literature').length,
      permanent: active.filter((n) => n.type === 'permanent').length,
      archived: notes.filter((n) => n.status === 'archived').length,
      links: linkCount,
    };
  }, [notes]);

  if (!isOpen) return null;

  const lastBackupLabel = lastBackupAt ? formatDateTime(lastBackupAt) : 'Never';

  const handleBackupJson = () => {
    const stamp = getLocalDateStamp();
    const filename = `mentalkasten-backup-${stamp}.json`;
    const json = exportWorkspaceJson({
      notes,
      draft,
      noteOrder,
      settings,
      theme: activeTheme,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    triggerBlobDownload(blob, filename);
    const savedAt = saveLastBackupAt();
    setLastBackupAt(savedAt);
    setPendingRestore(null);
    setFeedback({
      kind: 'success',
      message: `Saved complete backup (${notes.length} ${
        notes.length === 1 ? 'card' : 'cards'
      }) as ${filename}.`,
    });
  };

  const handleExportMarkdownZip = () => {
    const stamp = getLocalDateStamp();
    const filename = `mentalkasten-markdown-${stamp}.zip`;
    const blob = buildMarkdownZipBlob(notes, draft);
    triggerBlobDownload(blob, filename);
    setFeedback({
      kind: 'success',
      message: `Exported ${notes.length} Markdown ${
        notes.length === 1 ? 'file' : 'files'
      } as ${filename}.`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseImportedWorkspaceJson(text);
      if ('error' in result) {
        setPendingRestore(null);
        setFeedback({ kind: 'error', message: result.error });
      } else {
        setFeedback(null);
        setPendingRestore({ fileName: file.name, backup: result });
      }
    } catch {
      setPendingRestore(null);
      setFeedback({
        kind: 'error',
        message: 'Could not read the selected file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = (mode: 'replace' | 'merge') => {
    if (!pendingRestore) return;
    const { backup } = pendingRestore;
    const { importedCount, skippedCount } = onImportData(backup, mode);
    setPendingRestore(null);

    if (mode === 'replace') {
      setFeedback({
        kind: 'success',
        message: `Restored ${importedCount} ${
          importedCount === 1 ? 'card' : 'cards'
        } from backup and replaced the current library.`,
      });
    } else if (importedCount === 0) {
      setFeedback({
        kind: 'success',
        message: `All ${backup.notes.length} ${
          backup.notes.length === 1 ? 'card' : 'cards'
        } in this backup are already in your library.`,
      });
    } else if (skippedCount > 0) {
      setFeedback({
        kind: 'success',
        message: `Merged ${importedCount} new ${
          importedCount === 1 ? 'card' : 'cards'
        } (${skippedCount} existing ${skippedCount === 1 ? 'card' : 'cards'} kept).`,
      });
    } else {
      setFeedback({
        kind: 'success',
        message: `Merged ${importedCount} new ${
          importedCount === 1 ? 'card' : 'cards'
        } into your library.`,
      });
    }
  };

  const handleReset = () => {
    onResetDemoData();
    setConfirmReset(false);
    setPendingRestore(null);
    setFeedback({
      kind: 'success',
      message: 'Restored default MentalKasten demo notes and draft.',
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-settings-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[560px] max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.22)] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border)] flex items-center justify-between shrink-0">
          <div>
            <h2
              id="data-settings-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Archive & Data
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Customize appearance, print physical cards, or back up your local library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close settings modal"
          >
            <IconX className="w-5 h-5" stroke={1.75} />
          </button>
        </div>

        <div className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-6 overflow-y-auto paper-scroll">
          {/* Appearance / Theme Picker */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-secondary)]">
              <IconPalette className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              <span>Appearance</span>
            </h3>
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
                      {/* 3 small color dots representing Permanent, Literature, Fleeting */}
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

          {/* Inventory Grid */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2.5">
              Library Summary
            </h3>
            <dl className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="permanent" className="w-4 h-4" />
                  <span>Permanent</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.permanent}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="literature" className="w-4 h-4" />
                  <span>Literature</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.literature}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="fleeting" className="w-4 h-4" />
                  <span>Fleeting</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.fleeting}
                </dd>
              </div>
            </dl>
            <div className="mt-2.5 flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums px-0.5">
              <span>{stats.total} total notes</span>
              <span aria-hidden="true">·</span>
              <span>{stats.links} typed links</span>
              <span aria-hidden="true">·</span>
              <span>{stats.archived} archived</span>
            </div>
          </div>

          {/* Printable Hard-Copy Index Cards */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
              Physical Hard-Copy Export
            </h3>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPrintModal();
              }}
              className="w-full inline-flex items-center justify-between gap-3 px-4 py-3.5 text-left rounded-xl bg-[var(--surface-muted)]/60 hover:bg-[var(--surface-muted)] border border-[var(--border)] transition-colors cursor-pointer min-h-[56px]"
            >
              <span className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center justify-center shrink-0">
                  <IconPrinter className="w-4 h-4 text-[var(--text-primary)]" stroke={1.75} aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    Print Cards
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)]">
                    US Letter / A4 2×2 cut-out sheets, 4×6&quot;, or 3×5&quot; index cards
                  </span>
                </span>
              </span>
              <span className="text-sm font-medium text-[var(--text-primary)] shrink-0">
                Configure →
              </span>
            </button>
          </div>

          {/* Backup & Restore */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                Backup &amp; Restore
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Save backups to iCloud Drive, Google Drive, or Files. Last backup:{' '}
                <span className="font-medium text-[var(--text-primary)]">{lastBackupLabel}</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleBackupJson}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer"
              >
                <IconDownload className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span>Backup (JSON)</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer"
              >
                <IconUpload className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                <span>Restore (JSON)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={handleExportMarkdownZip}
              className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--surface-muted)]/45 hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer"
            >
              <IconFileText className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
              <span>Export Markdown (.zip)</span>
            </button>

            {/* Safe Restore Confirmation */}
            {pendingRestore && (
              <div
                role="region"
                aria-label="Confirm backup restore"
                className="rounded-xl bg-[var(--surface-muted)]/80 border border-[var(--border-strong)] p-4 space-y-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                    Found {pendingRestore.backup.notes.length}{' '}
                    {pendingRestore.backup.notes.length === 1 ? 'card' : 'cards'} and{' '}
                    {pendingRestore.backup.linkCount}{' '}
                    {pendingRestore.backup.linkCount === 1 ? 'link' : 'links'} from{' '}
                    {pendingRestore.backup.exportedAt
                      ? formatDateTime(pendingRestore.backup.exportedAt)
                      : 'an unknown date'}
                    .
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    File: <span className="font-mono">{pendingRestore.fileName}</span>. Replace
                    overwrites your current library; Merge adds only new card IDs.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmRestore('replace')}
                    className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer"
                  >
                    Replace Library
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmRestore('merge')}
                    className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer"
                  >
                    Merge
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="inline-flex items-center justify-center px-3 min-h-[44px] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Reset to Demo Data */}
          <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Reset to Demo Data
              </div>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                Restore the 9 sample notes and starter workbench draft.
              </p>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 min-h-[44px] text-sm font-medium text-white rounded-full cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--danger-fg)' }}
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-4 min-h-[44px] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--danger-fg)] border border-[var(--border)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                <IconRotate className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <span>Reset Demo</span>
              </button>
            )}
          </div>

          {feedback && (
            <div
              className="px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2 border"
              style={
                feedback.kind === 'success'
                  ? {
                      backgroundColor: 'var(--perm-bg)',
                      borderColor: 'var(--perm-border)',
                      color: 'var(--perm-accent)',
                    }
                  : {
                      backgroundColor: 'var(--danger-bg)',
                      borderColor: 'var(--danger-border)',
                      color: 'var(--danger-fg)',
                    }
              }
            >
              {feedback.kind === 'success' && (
                <IconCheck className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
