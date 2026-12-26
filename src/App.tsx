import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  IconCards,
  IconDatabase,
  IconEdit,
  IconHelp,
  IconPrinter,
  IconSearch,
  IconSettings,
  IconStack2,
} from '@tabler/icons-react';
import { DataSettingsModal } from './components/DataSettingsModal';
import { DistillModal } from './components/DistillModal';
import { NamingHelpSheet } from './components/NamingHelpSheet';
import { PrintCardsModal } from './components/PrintCardsModal';
import { PrintSheetPortal } from './components/PrintSheetRenderer';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { RolodexView } from './components/RolodexView';
import { SettingsView } from './components/SettingsView';
import { SlipBoxView } from './components/SlipBoxView';
import { WorkbenchView } from './components/WorkbenchView';
import {
  createDefaultState,
  loadPersistedState,
  ParsedWorkspaceBackup,
  savePersistedState,
} from './lib/storage';
import { applyAndSaveTheme, loadSavedTheme, ThemeId } from './lib/theme';
import {
  formatCardIdFormatLabel,
  generateNoteId,
  migrateNoteIds,
  normalizeTag,
  sortNotesForDeck,
} from './lib/zettel';
import {
  AppPersistedState,
  CardIdSettings,
  LinkRelationship,
  Note,
  NoteType,
  PrintOptions,
  SlipBoxFilter,
  ViewMode,
  WorkbenchDraft,
} from './types/note';

const VIEW_TABS: Array<{ id: ViewMode; label: string }> = [
  { id: 'rolodex', label: 'Rolodex' },
  { id: 'slipbox', label: 'Slip Box' },
  { id: 'workbench', label: 'Workbench' },
];

const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  scope: 'all',
  format: 'sheet-4up',
  orientation: 'portrait',
  showLinks: true,
  showTags: true,
  showSource: true,
  showAttachment: true,
  showCropMarks: true,
};

export default function App() {
  const [state, setState] = useState<AppPersistedState>(() => loadPersistedState());
  const [activeTheme, setActiveTheme] = useState<ThemeId>(() => loadSavedTheme());

  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureDefaultType, setCaptureDefaultType] = useState<NoteType>('fleeting');
  const [distillSourceNote, setDistillSourceNote] = useState<Note | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsViewOpen, setSettingsViewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Shared search queries so mobile search icon & Print "Current Filtered View" work seamlessly
  const [rolodexSearch, setRolodexSearch] = useState('');
  const [slipboxSearch, setSlipboxSearch] = useState('');
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [isSlipBoxEditing, setIsSlipBoxEditing] = useState(false);

  // Printable Hard-Copy Index Cards state
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printOptions, setPrintOptions] = useState<PrintOptions>(DEFAULT_PRINT_OPTIONS);
  const [printTargetCardId, setPrintTargetCardId] = useState<string | null>(null);

  // Global Print Guides overlay toggle (persisted, default off)
  const [showPrintGuides, setShowPrintGuides] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('mentalkasten_show_print_guides_v1') === 'true';
    } catch {
      return false;
    }
  });

  const handleTogglePrintGuides = useCallback(() => {
    setShowPrintGuides((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('mentalkasten_show_print_guides_v1', String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    savePersistedState(state);
  }, [state]);

  const handleSelectTheme = useCallback((nextTheme: ThemeId) => {
    setActiveTheme(nextTheme);
    applyAndSaveTheme(nextTheme);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCaptureDefaultType('fleeting');
        setCaptureOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const openCaptureModal = useCallback((defaultType: NoteType = 'fleeting') => {
    flushSync(() => {
      setCaptureDefaultType(defaultType);
      setCaptureOpen(true);
    });
    const el = document.getElementById('capture-title') as HTMLTextAreaElement | null;
    el?.focus();
    requestAnimationFrame(() => el?.focus());
  }, []);

  const handleSetView = useCallback((view: ViewMode) => {
    setSettingsViewOpen(false);
    setState((prev) => ({ ...prev, activeView: view }));
  }, []);

  const handleSelectNote = useCallback((id: string) => {
    setState((prev) => ({ ...prev, selectedNoteId: id }));
  }, []);

  const handleReorderNotes = useCallback((orderedIds: string[]) => {
    setState((prev) => ({ ...prev, noteOrder: orderedIds }));
  }, []);

  const handleSetRolodexFilter = useCallback((rolodexFilter: 'all' | NoteType) => {
    setState((prev) => ({ ...prev, rolodexFilter }));
  }, []);

  const handleSetSlipBoxFilter = useCallback((slipboxFilter: SlipBoxFilter) => {
    setState((prev) => ({ ...prev, slipboxFilter }));
  }, []);

  const handleCreateNote = useCallback(
    (newNote: Note) => {
      setState((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
        noteOrder: [newNote.id, ...prev.noteOrder.filter((id) => id !== newNote.id)],
        selectedNoteId: newNote.id,
        rolodexFilter:
          prev.rolodexFilter !== 'all' && prev.rolodexFilter !== newNote.type
            ? 'all'
            : prev.rolodexFilter,
        slipboxFilter:
          prev.slipboxFilter !== 'all' && prev.slipboxFilter !== newNote.type
            ? 'all'
            : prev.slipboxFilter,
      }));
      showToast(`Saved note ${newNote.id}`);
    },
    [showToast]
  );

  const handleUpdateNote = useCallback((id: string, patch: Partial<Note>) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n
      ),
    }));
  }, []);

  const handleAddLink = useCallback(
    (sourceId: string, targetId: string, relationship: LinkRelationship) => {
      if (sourceId === targetId) return;
      setState((prev) => ({
        ...prev,
        notes: prev.notes.map((n) => {
          if (n.id !== sourceId) return n;
          const existingIdx = n.links.findIndex((l) => l.targetId === targetId);
          const nextLinks =
            existingIdx >= 0
              ? n.links.map((l, idx) =>
                  idx === existingIdx ? { targetId, relationship } : l
                )
              : [...n.links, { targetId, relationship }];
          return { ...n, links: nextLinks, updatedAt: Date.now() };
        }),
      }));
    },
    []
  );

  const handleRemoveLink = useCallback((sourceId: string, targetId: string) => {
    setState((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => {
        if (n.id !== sourceId) return n;
        return {
          ...n,
          links: n.links.filter((l) => l.targetId !== targetId),
          updatedAt: Date.now(),
        };
      }),
    }));
  }, []);

  const handleDeleteNote = useCallback(
    (id: string) => {
      setState((prev) => {
        const remaining = prev.notes
          .filter((n) => n.id !== id)
          .map((n) => ({
            ...n,
            links: n.links.filter((l) => l.targetId !== id),
          }));
        return {
          ...prev,
          notes: remaining,
          noteOrder: prev.noteOrder.filter((oid) => oid !== id),
          selectedNoteId:
            prev.selectedNoteId === id ? remaining[0]?.id ?? null : prev.selectedNoteId,
        };
      });
      showToast(`Deleted note ${id}`);
    },
    [showToast]
  );

  const handleCompleteDistill = useCallback(
    ({
      newPermanentNote,
      archiveSourceId,
    }: {
      newPermanentNote: Note;
      archiveSourceId: string | null;
    }) => {
      setState((prev) => {
        const updatedNotes = prev.notes.map((n) => {
          if (archiveSourceId && n.id === archiveSourceId) {
            return { ...n, status: 'archived' as const, updatedAt: Date.now() };
          }
          return n;
        });

        return {
          ...prev,
          notes: [newPermanentNote, ...updatedNotes],
          noteOrder: [
            newPermanentNote.id,
            ...prev.noteOrder.filter((id) => id !== newPermanentNote.id),
          ],
          selectedNoteId: newPermanentNote.id,
          rolodexFilter:
            prev.rolodexFilter === 'fleeting' || prev.rolodexFilter === 'literature'
              ? 'all'
              : prev.rolodexFilter,
          slipboxFilter:
            prev.slipboxFilter === 'fleeting' || prev.slipboxFilter === 'literature'
              ? 'permanent'
              : prev.slipboxFilter,
        };
      });
      setDistillSourceNote(null);
      showToast(`Distilled permanent note ${newPermanentNote.id}`);
    },
    [showToast]
  );

  const handleUpdateDraft = useCallback((patch: Partial<WorkbenchDraft>) => {
    setState((prev) => ({
      ...prev,
      draft: {
        ...prev.draft,
        ...patch,
        updatedAt: Date.now(),
      },
    }));
  }, []);

  const handleSaveDraftAsCard = useCallback(() => {
    const title = state.draft.title.trim() || 'Untitled Synthesis';
    const content = state.draft.content;
    if (!state.draft.title.trim() && !content.trim()) return;

    const now = Date.now();
    const id = generateNoteId('permanent', state.notes, undefined, state.settings.idFormat);
    const newNote: Note = {
      id,
      type: 'permanent',
      title,
      content,
      tags: [],
      links: [],
      sketches: state.draft.sketches ? [...state.draft.sketches] : undefined,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    handleCreateNote(newNote);
    showToast(`Saved draft as Permanent note ${id}`);
  }, [state.draft, state.notes, state.settings.idFormat, handleCreateNote, showToast]);

  const handleInspectNoteFromWorkbench = useCallback((noteId: string) => {
    setState((prev) => ({
      ...prev,
      activeView: 'slipbox',
      slipboxFilter: 'all',
      selectedNoteId: noteId,
    }));
  }, []);

  const handleImportData = useCallback(
    (
      backup: ParsedWorkspaceBackup,
      mode: 'replace' | 'merge'
    ): { importedCount: number; skippedCount: number } => {
      if (mode === 'replace') {
        const validIds = new Set(backup.notes.map((n) => n.id));
        const baseOrder = (backup.noteOrder ?? []).filter((id) => validIds.has(id));
        const seen = new Set(baseOrder);
        const mergedOrder = [
          ...baseOrder,
          ...backup.notes.map((n) => n.id).filter((id) => !seen.has(id)),
        ];

        setState((prev) => ({
          ...prev,
          notes: backup.notes,
          noteOrder: mergedOrder,
          selectedNoteId: backup.notes[0]?.id ?? null,
          draft: backup.draft ?? prev.draft,
          settings: backup.settings ?? prev.settings,
        }));

        if (backup.theme) {
          handleSelectTheme(backup.theme);
        }

        const count = backup.notes.length;
        showToast(`Restored ${count} ${count === 1 ? 'card' : 'cards'} from backup`);
        return { importedCount: count, skippedCount: 0 };
      }

      const existingIds = new Set(state.notes.map((n) => n.id));
      const newNotes = backup.notes.filter((n) => !existingIds.has(n.id));
      const skippedCount = backup.notes.length - newNotes.length;

      if (newNotes.length > 0) {
        setState((prev) => {
          const prevIds = new Set(prev.notes.map((n) => n.id));
          const freshNotes = backup.notes.filter((n) => !prevIds.has(n.id));
          if (freshNotes.length === 0) return prev;
          return {
            ...prev,
            notes: [...prev.notes, ...freshNotes],
            noteOrder: [...prev.noteOrder, ...freshNotes.map((n) => n.id)],
            selectedNoteId: prev.selectedNoteId ?? freshNotes[0]?.id ?? null,
          };
        });
        showToast(
          `Merged ${newNotes.length} new ${
            newNotes.length === 1 ? 'card' : 'cards'
          } into library`
        );
      } else {
        showToast('All cards in backup are already in your library');
      }

      return { importedCount: newNotes.length, skippedCount };
    },
    [state.notes, handleSelectTheme, showToast]
  );

  const handleResetDemoData = useCallback(() => {
    setState((prev) => ({
      ...createDefaultState(),
      activeView: prev.activeView,
      settings: prev.settings,
    }));
  }, []);

  const handleUpdateIdSettings = useCallback((nextIdFormat: CardIdSettings) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        idFormat: nextIdFormat,
      },
    }));
  }, []);

  const handleMigrateExistingIds = useCallback(
    (targetSettings: CardIdSettings) => {
      const totalCards = state.notes.length;
      if (totalCards === 0) return;

      setState((prev) => {
        const migrated = migrateNoteIds({
          notes: prev.notes,
          noteOrder: prev.noteOrder,
          selectedNoteId: prev.selectedNoteId,
          draft: prev.draft,
          idSettings: targetSettings,
        });
        return {
          ...prev,
          notes: migrated.notes,
          noteOrder: migrated.noteOrder,
          selectedNoteId: migrated.selectedNoteId,
          draft: migrated.draft,
          settings: {
            ...prev.settings,
            idFormat: targetSettings,
          },
        };
      });

      showToast(
        `Migrated ${totalCards} ${
          totalCards === 1 ? 'card' : 'cards'
        } to ${formatCardIdFormatLabel(targetSettings)}`
      );
    },
    [state.notes.length, showToast]
  );

  const handleRenameTag = useCallback(
    (oldTag: string, rawNewTag: string) => {
      const nextTag = normalizeTag(rawNewTag);
      if (!nextTag || nextTag === oldTag) return;

      const affectedCount = state.notes.filter((n) =>
        n.tags.includes(oldTag)
      ).length;
      const mergedIntoExisting = state.notes.some((n) =>
        n.tags.includes(nextTag)
      );

      setState((prev) => {
        const now = Date.now();
        const updatedNotes = prev.notes.map((note) => {
          if (!note.tags.includes(oldTag)) return note;
          const replaced = note.tags.map((t) => (t === oldTag ? nextTag : t));
          return {
            ...note,
            tags: Array.from(new Set(replaced)),
            updatedAt: now,
          };
        });
        return {
          ...prev,
          notes: updatedNotes,
        };
      });

      if (mergedIntoExisting) {
        showToast(`Merged #${oldTag} into #${nextTag}`);
      } else {
        showToast(
          `Renamed #${oldTag} to #${nextTag} across ${affectedCount} ${
            affectedCount === 1 ? 'note' : 'notes'
          }`
        );
      }
    },
    [state.notes, showToast]
  );

  const handleDeleteTag = useCallback(
    (tagToDelete: string) => {
      const affectedCount = state.notes.filter((n) =>
        n.tags.includes(tagToDelete)
      ).length;

      setState((prev) => {
        const now = Date.now();
        const updatedNotes = prev.notes.map((note) => {
          if (!note.tags.includes(tagToDelete)) return note;
          return {
            ...note,
            tags: note.tags.filter((t) => t !== tagToDelete),
            updatedAt: now,
          };
        });
        return {
          ...prev,
          notes: updatedNotes,
        };
      });

      showToast(
        `Removed #${tagToDelete} from ${affectedCount} ${
          affectedCount === 1 ? 'note' : 'notes'
        }`
      );
    },
    [state.notes, showToast]
  );

  // Open Print Modal pre-selected for a single card or general batch
  const handleOpenPrintSingleCard = useCallback((noteId: string) => {
    setPrintTargetCardId(noteId);
    setPrintOptions((prev) => ({ ...prev, scope: 'current' }));
    setPrintModalOpen(true);
  }, []);

  const handleOpenPrintFromArchive = useCallback(() => {
    setPrintTargetCardId(state.selectedNoteId);
    setPrintOptions((prev) => ({
      ...prev,
      scope: prev.scope === 'current' ? 'all' : prev.scope,
    }));
    setPrintModalOpen(true);
  }, [state.selectedNoteId]);

  // Compute exact ordered list of cards to print respecting manual noteOrder
  const activePrintCardId = printTargetCardId ?? state.selectedNoteId;
  const activePrintCard = useMemo(
    () => state.notes.find((n) => n.id === activePrintCardId) ?? null,
    [state.notes, activePrintCardId]
  );

  const notesToPrint = useMemo(() => {
    let subset: Note[];
    if (printOptions.scope === 'current') {
      subset = activePrintCard ? [activePrintCard] : [];
    } else if (printOptions.scope === 'permanent') {
      subset = state.notes.filter(
        (n) => n.status === 'active' && n.type === 'permanent'
      );
    } else if (printOptions.scope === 'filtered') {
      if (state.activeView === 'slipbox') {
        const base =
          state.slipboxFilter === 'archived'
            ? state.notes.filter((n) => n.status === 'archived')
            : state.slipboxFilter === 'all'
            ? state.notes.filter((n) => n.status === 'active')
            : state.notes.filter(
                (n) => n.status === 'active' && n.type === state.slipboxFilter
              );
        const q = slipboxSearch.trim().toLowerCase();
        subset = !q
          ? base
          : base.filter(
              (n) =>
                n.id.toLowerCase().includes(q) ||
                n.title.toLowerCase().includes(q) ||
                n.content.toLowerCase().includes(q) ||
                n.tags.some((t) => t.toLowerCase().includes(q))
            );
      } else {
        const base =
          state.rolodexFilter === 'all'
            ? state.notes.filter((n) => n.status === 'active')
            : state.notes.filter(
                (n) => n.status === 'active' && n.type === state.rolodexFilter
              );
        const q = rolodexSearch.trim().toLowerCase();
        subset = !q
          ? base
          : base.filter(
              (n) =>
                n.id.toLowerCase().includes(q) ||
                n.title.toLowerCase().includes(q) ||
                n.content.toLowerCase().includes(q) ||
                n.tags.some((t) => t.toLowerCase().includes(q))
            );
      }
    } else {
      subset = state.notes.filter((n) => n.status === 'active');
    }

    return sortNotesForDeck(subset, state.noteOrder);
  }, [
    printOptions.scope,
    activePrintCard,
    state.notes,
    state.noteOrder,
    state.activeView,
    state.slipboxFilter,
    state.rolodexFilter,
    slipboxSearch,
    rolodexSearch,
  ]);

  const handleExecutePrint = useCallback(() => {
    window.print();
  }, []);

  const handleMobileSearchClick = () => {
    setSettingsViewOpen(false);
    if (state.activeView === 'rolodex') {
      const next = !showMobileSearch;
      flushSync(() => setShowMobileSearch(next));
      if (next) searchInputRef.current?.focus();
    } else {
      flushSync(() => {
        setShowMobileSearch(true);
        handleSetView('rolodex');
      });
      searchInputRef.current?.focus();
    }
  };

  return (
    <>
      <div
        className={`no-print flex flex-col app-canvas text-[var(--text-primary)] ${
          !settingsViewOpen
            ? 'h-[100dvh] overflow-hidden'
            : 'min-h-dvh'
        }`}
      >
        {/* Translucent Frosted Glass Header */}
        <header
          className="sticky top-0 z-30 backdrop-blur-md border-b border-[var(--border)]"
          style={{ backgroundColor: 'var(--header-bg)' }}
        >
          <div className="max-w-[1400px] mx-auto px-3 md:px-6 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-8">
            {/* Zone 1: Editorial Serif Wordmark */}
            <button
              type="button"
              onClick={() => {
                if (settingsViewOpen) {
                  setSettingsViewOpen(false);
                } else {
                  handleSetView('rolodex');
                }
              }}
              className="font-serif text-[18px] md:text-[20px] font-medium tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px] flex items-center"
            >
              MentalKasten
            </button>

            {/* Zone 2 (iPad & Desktop >= 768px): Centered Underline Tabs */}
            <nav
              className="hidden md:inline-flex items-center gap-6"
              aria-label="Primary visual metaphors"
            >
              {VIEW_TABS.map((tab) => {
                const isActive = !settingsViewOpen && state.activeView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSetView(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`px-1 min-h-[44px] text-sm border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'text-[var(--text-primary)] font-semibold border-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] font-medium border-transparent hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Desktop Archive & Data | Mobile Search + Settings */}
            <div className="flex items-center gap-0.5 sm:gap-1 md:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleMobileSearchClick}
                aria-label="Toggle search"
                aria-pressed={showMobileSearch}
                className={`md:hidden w-10 h-10 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  showMobileSearch
                    ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <IconSearch className="w-5 h-5" stroke={1.75} />
              </button>

              <button
                type="button"
                onClick={handleOpenPrintFromArchive}
                aria-label="Print Index Cards"
                title="Print Index Cards"
                className="w-10 h-10 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
              >
                <IconPrinter className="w-5 h-5" stroke={1.75} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                aria-label="MentalKasten Guide"
                title="MentalKasten Guide"
                className="w-10 h-10 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
              >
                <IconHelp className="w-5 h-5" stroke={1.75} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSettingsViewOpen((v) => !v)}
                aria-label="Settings"
                aria-pressed={settingsViewOpen}
                title="Settings (Card ID & Tag Manager)"
                className={`w-10 h-10 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
                  settingsViewOpen
                    ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <IconSettings className="w-5 h-5" stroke={1.75} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Archive & Data"
                title="Archive & Data"
                className="w-10 h-10 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]"
              >
                <IconDatabase className="w-5 h-5" stroke={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Active View Workspace */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {settingsViewOpen ? (
            <SettingsView
              notes={state.notes}
              idSettings={state.settings.idFormat}
              activeTheme={activeTheme}
              onSelectTheme={handleSelectTheme}
              onUpdateIdSettings={handleUpdateIdSettings}
              onMigrateExistingIds={handleMigrateExistingIds}
              onRenameTag={handleRenameTag}
              onDeleteTag={handleDeleteTag}
              onBack={() => setSettingsViewOpen(false)}
            />
          ) : (
            <>
              {state.activeView === 'rolodex' && (
                <RolodexView
                  notes={state.notes}
                  noteOrder={state.noteOrder}
                  selectedNoteId={state.selectedNoteId}
                  rolodexFilter={state.rolodexFilter}
                  searchQuery={rolodexSearch}
                  showMobileSearch={showMobileSearch}
                  searchInputRef={searchInputRef}
                  hasOpenModal={
                    captureOpen ||
                    Boolean(distillSourceNote) ||
                    settingsOpen ||
                    printModalOpen ||
                    helpOpen
                  }
                  onSearchChange={setRolodexSearch}
                  onFilterChange={handleSetRolodexFilter}
                  onSelectNote={handleSelectNote}
                  onUpdateNote={handleUpdateNote}
                  onAddLink={handleAddLink}
                  onRemoveLink={handleRemoveLink}
                  onDeleteNote={handleDeleteNote}
                  onOpenDistill={(note) => setDistillSourceNote(note)}
                  onOpenCapture={openCaptureModal}
                  onPrintSingleCard={handleOpenPrintSingleCard}
                  onOpenHelp={() => setHelpOpen(true)}
                  showPrintGuides={showPrintGuides}
                  onTogglePrintGuides={handleTogglePrintGuides}
                  printOptions={printOptions}
                />
              )}

              {state.activeView === 'slipbox' && (
                <SlipBoxView
                  notes={state.notes}
                  noteOrder={state.noteOrder}
                  selectedNoteId={state.selectedNoteId}
                  filter={state.slipboxFilter}
                  searchQuery={slipboxSearch}
                  onSearchChange={setSlipboxSearch}
                  onFilterChange={handleSetSlipBoxFilter}
                  onSelectNote={handleSelectNote}
                  onReorderNotes={handleReorderNotes}
                  onUpdateNote={handleUpdateNote}
                  onAddLink={handleAddLink}
                  onRemoveLink={handleRemoveLink}
                  onDeleteNote={handleDeleteNote}
                  onOpenDistill={(note) => setDistillSourceNote(note)}
                  onOpenCapture={openCaptureModal}
                  onPrintSingleCard={handleOpenPrintSingleCard}
                  onOpenHelp={() => setHelpOpen(true)}
                  showPrintGuides={showPrintGuides}
                  onTogglePrintGuides={handleTogglePrintGuides}
                  printOptions={printOptions}
                  onEditingChange={setIsSlipBoxEditing}
                />
              )}

              {state.activeView === 'workbench' && (
                <WorkbenchView
                  notes={state.notes}
                  noteOrder={state.noteOrder}
                  draft={state.draft}
                  onUpdateDraft={handleUpdateDraft}
                  onSaveDraftAsCard={handleSaveDraftAsCard}
                  onInspectNoteInSlipBox={handleInspectNoteFromWorkbench}
                  showPrintGuides={showPrintGuides}
                  printOptions={printOptions}
                />
              )}
            </>
          )}
        </main>

        {/* Minimal Copyright Footer */}
        <footer
          className={`hidden md:block no-print border-t border-[var(--border)]/50 text-xs text-[var(--text-muted)] text-center px-4 shrink-0 ${
            !settingsViewOpen
              ? 'py-1.5 pb-1.5'
              : 'py-4 pb-4'
          }`}
        >
          MentalKasten © 2026 Chris Adkins
        </footer>

        {/* Floating Capture button removed on Slip Box (has dedicated + New button) */}

        {/* Fixed Mobile Bottom Tab Bar (< 768px) with safe-area padding */}
        <nav
          aria-label="Mobile view switcher"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 backdrop-blur-md border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]"
          style={{ backgroundColor: 'var(--header-bg)' }}
        >
          <div className="grid grid-cols-3 min-h-[52px]">
            {[
              { id: 'rolodex' as const, label: 'Rolodex', Icon: IconCards },
              { id: 'slipbox' as const, label: 'Slip Box', Icon: IconStack2 },
              { id: 'workbench' as const, label: 'Workbench', Icon: IconEdit },
            ].map(({ id, label, Icon }) => {
              const active = !settingsViewOpen && state.activeView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSetView(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon
                    className="w-[22px] h-[22px]"
                    stroke={active ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium tracking-tight">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Subtle Transient Toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-[84px] md:bottom-6 left-4 md:left-6 z-40 px-4 py-2.5 text-sm font-medium theme-cta rounded-full shadow-lg"
          >
            {toastMessage}
          </div>
        )}

        {/* Modals */}
        <QuickCaptureModal
          isOpen={captureOpen}
          defaultType={captureDefaultType}
          existingNotes={state.notes}
          noteOrder={state.noteOrder}
          idSettings={state.settings.idFormat}
          onClose={() => setCaptureOpen(false)}
          onCreateNote={handleCreateNote}
          onOpenSettings={() => {
            setCaptureOpen(false);
            setSettingsViewOpen(true);
          }}
        />

        <DistillModal
          sourceNote={distillSourceNote}
          allNotes={state.notes}
          idSettings={state.settings.idFormat}
          onClose={() => setDistillSourceNote(null)}
          onCompleteDistill={handleCompleteDistill}
        />

        <DataSettingsModal
          isOpen={settingsOpen}
          notes={state.notes}
          noteOrder={state.noteOrder}
          draft={state.draft}
          settings={state.settings}
          activeTheme={activeTheme}
          onSelectTheme={handleSelectTheme}
          onClose={() => setSettingsOpen(false)}
          onImportData={handleImportData}
          onResetDemoData={handleResetDemoData}
          onOpenPrintModal={handleOpenPrintFromArchive}
        />

        <PrintCardsModal
          isOpen={printModalOpen}
          options={printOptions}
          notesToPrint={notesToPrint}
          allNotes={state.notes}
          currentCardTitle={activePrintCard?.title}
          onChangeOptions={(patch) =>
            setPrintOptions((prev) => ({ ...prev, ...patch }))
          }
          onClose={() => setPrintModalOpen(false)}
          onExecutePrint={handleExecutePrint}
        />

        <NamingHelpSheet isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
      </div>

      {/* Pure CSS @media print Portal — hidden on screen, renders physical cards on print */}
      <PrintSheetPortal
        notesToPrint={notesToPrint}
        allNotes={state.notes}
        options={printOptions}
      />
    </>
  );
}
