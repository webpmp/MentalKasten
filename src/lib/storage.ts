import { createSeedDraft, createSeedNotes } from '../data/seedNotes';
import {
  AppPersistedState,
  AppSettings,
  CardIdFormat,
  LinkRelationship,
  Note,
  NoteSketch,
  NoteStatus,
  NoteType,
  SlipBoxFilter,
  ViewMode,
  WorkbenchDraft,
} from '../types/note';
import { ThemeId } from './theme';
import { sanitizeIdPrefix } from './zettel';

const STORAGE_KEY = 'mentalkasten_slipdeck_v1';
const LAST_BACKUP_KEY = 'mentalkasten_last_backup_at_v1';

const VALID_THEMES: ThemeId[] = ['archival', 'monochrome', 'coastal'];

const VALID_TYPES: NoteType[] = ['fleeting', 'literature', 'permanent'];
const VALID_RELATIONSHIPS: LinkRelationship[] = [
  'related',
  'supports',
  'disagrees',
  'structure',
];
const VALID_STATUSES: NoteStatus[] = ['active', 'archived'];
const VALID_VIEWS: ViewMode[] = ['rolodex', 'slipbox', 'workbench'];
const VALID_SLIPBOX_FILTERS: SlipBoxFilter[] = [
  'all',
  'fleeting',
  'literature',
  'permanent',
  'archived',
];

const VALID_ID_FORMATS: CardIdFormat[] = [
  'timestamp',
  'sequential',
  'prefixed',
  'folgezettel',
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  idFormat: {
    format: 'timestamp',
    prefix: 'A',
    digits: 4,
  },
};

export function sanitizeAppSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return { idFormat: { ...DEFAULT_APP_SETTINGS.idFormat } };
  }
  const obj = raw as Record<string, unknown>;
  const rawIdFormat =
    obj.idFormat && typeof obj.idFormat === 'object'
      ? (obj.idFormat as Record<string, unknown>)
      : {};

  const format: CardIdFormat = VALID_ID_FORMATS.includes(
    rawIdFormat.format as CardIdFormat
  )
    ? (rawIdFormat.format as CardIdFormat)
    : DEFAULT_APP_SETTINGS.idFormat.format;

  const prefix =
    typeof rawIdFormat.prefix === 'string'
      ? sanitizeIdPrefix(rawIdFormat.prefix)
      : DEFAULT_APP_SETTINGS.idFormat.prefix;

  const rawDigits =
    typeof rawIdFormat.digits === 'number'
      ? Math.floor(rawIdFormat.digits)
      : DEFAULT_APP_SETTINGS.idFormat.digits;
  const digits = Math.max(1, Math.min(8, Number.isFinite(rawDigits) ? rawDigits : 4));

  return {
    idFormat: {
      format,
      prefix,
      digits,
    },
  };
}

function isSafeImageDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    (val.startsWith('data:image/png;base64,') ||
      val.startsWith('data:image/jpeg;base64,') ||
      val.startsWith('data:image/webp;base64,'))
  );
}

function sanitizeSketchesArray(raw: unknown): NoteSketch[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .filter(
      (s) =>
        typeof s.id === 'string' &&
        s.id.trim().length > 0 &&
        isSafeImageDataUrl(s.dataUrl)
    )
    .map((s) => ({
      id: (s.id as string).trim(),
      dataUrl: s.dataUrl as string,
      createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

export function createDefaultState(): AppPersistedState {
  const notes = createSeedNotes();
  return {
    version: 2,
    notes,
    noteOrder: notes.map((n) => n.id),
    activeView: 'rolodex',
    selectedNoteId: notes[0]?.id ?? null,
    slipboxFilter: 'all',
    rolodexFilter: 'all',
    draft: createSeedDraft(),
    settings: { idFormat: { ...DEFAULT_APP_SETTINGS.idFormat } },
  };
}

export function loadPersistedState(): AppPersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw) as Partial<AppPersistedState>;
    if (!Array.isArray(parsed.notes)) return createDefaultState();

    const sanitizedNotes = sanitizeNotesArray(parsed.notes);
    const validIds = new Set(sanitizedNotes.map((n) => n.id));
    const rawOrder = Array.isArray(parsed.noteOrder)
      ? parsed.noteOrder.filter(
          (id): id is string => typeof id === 'string' && validIds.has(id)
        )
      : [];
    const seenOrder = new Set(rawOrder);
    const noteOrder = [
      ...rawOrder,
      ...sanitizedNotes.map((n) => n.id).filter((id) => !seenOrder.has(id)),
    ];

    const activeView: ViewMode = VALID_VIEWS.includes(parsed.activeView as ViewMode)
      ? (parsed.activeView as ViewMode)
      : 'rolodex';
    const slipboxFilter: SlipBoxFilter = VALID_SLIPBOX_FILTERS.includes(
      parsed.slipboxFilter as SlipBoxFilter
    )
      ? (parsed.slipboxFilter as SlipBoxFilter)
      : 'all';
    const rolodexFilter =
      parsed.rolodexFilter === 'all' ||
      VALID_TYPES.includes(parsed.rolodexFilter as NoteType)
        ? (parsed.rolodexFilter as 'all' | NoteType)
        : 'all';

    const selectedNoteId =
      typeof parsed.selectedNoteId === 'string' && validIds.has(parsed.selectedNoteId)
        ? parsed.selectedNoteId
        : sanitizedNotes[0]?.id ?? null;

    const draft: WorkbenchDraft =
      parsed.draft && typeof parsed.draft.content === 'string'
        ? {
            title:
              typeof parsed.draft.title === 'string'
                ? parsed.draft.title
                : 'Untitled Synthesis',
            content: parsed.draft.content,
            focalNoteId:
              typeof parsed.draft.focalNoteId === 'string'
                ? parsed.draft.focalNoteId
                : null,
            sketches: sanitizeSketchesArray(parsed.draft.sketches),
            updatedAt:
              typeof parsed.draft.updatedAt === 'number'
                ? parsed.draft.updatedAt
                : Date.now(),
          }
        : createSeedDraft();

    return {
      version: 2,
      notes: sanitizedNotes,
      noteOrder,
      activeView,
      selectedNoteId,
      slipboxFilter,
      rolodexFilter,
      draft,
      settings: sanitizeAppSettings(parsed.settings),
    };
  } catch {
    return createDefaultState();
  }
}

export function savePersistedState(state: AppPersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues silently so editing never crashes
  }
}

export function loadLastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLastBackupAt(timestamp = Date.now()): number {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(timestamp));
  } catch {
    // Ignore storage quota issues silently
  }
  return timestamp;
}

export function sanitizeNotesArray(rawNotes: unknown[]): Note[] {
  const valid: Note[] = [];
  const seenIds = new Set<string>();

  for (const item of rawNotes) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const type: NoteType = VALID_TYPES.includes(obj.type as NoteType)
      ? (obj.type as NoteType)
      : 'fleeting';

    const status: NoteStatus = VALID_STATUSES.includes(obj.status as NoteStatus)
      ? (obj.status as NoteStatus)
      : 'active';

    const tags = Array.isArray(obj.tags)
      ? obj.tags
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().toLowerCase())
      : [];

    const links = Array.isArray(obj.links)
      ? obj.links
          .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
          .map((l) => ({
            targetId: typeof l.targetId === 'string' ? l.targetId.trim() : '',
            relationship: VALID_RELATIONSHIPS.includes(l.relationship as LinkRelationship)
              ? (l.relationship as LinkRelationship)
              : ('related' as LinkRelationship),
          }))
          .filter((l) => l.targetId.length > 0 && l.targetId !== id)
      : [];

    const sketches = sanitizeSketchesArray(obj.sketches);

    valid.push({
      id,
      type,
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : 'Untitled Note',
      content: typeof obj.content === 'string' ? obj.content : '',
      source: typeof obj.source === 'string' && obj.source.trim() ? obj.source : undefined,
      attachment: isSafeImageDataUrl(obj.attachment) ? obj.attachment : undefined,
      sketches,
      tags,
      links,
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
      updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
      status,
    });
  }

  return valid;
}

export interface ParsedWorkspaceBackup {
  notes: Note[];
  noteOrder?: string[];
  draft?: WorkbenchDraft;
  settings?: AppSettings;
  theme?: ThemeId;
  exportedAt?: string;
  linkCount: number;
}

export function exportWorkspaceJson(params: {
  notes: Note[];
  draft: WorkbenchDraft;
  noteOrder: string[];
  settings: AppSettings;
  theme: ThemeId;
}): string {
  const payload = {
    app: 'MentalKasten',
    version: 3,
    exportedAt: new Date().toISOString(),
    theme: params.theme,
    settings: params.settings,
    noteOrder: params.noteOrder,
    notes: params.notes,
    draft: params.draft,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedWorkspaceJson(
  rawText: string
): ParsedWorkspaceBackup | { error: string } {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    let rawNotes: unknown[] | null = null;
    let draft: WorkbenchDraft | undefined;
    let noteOrder: string[] | undefined;
    let settings: AppSettings | undefined;
    let theme: ThemeId | undefined;
    let exportedAt: string | undefined;

    if (Array.isArray(parsed)) {
      rawNotes = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.notes)) {
        rawNotes = obj.notes;
      }
      if (Array.isArray(obj.noteOrder)) {
        noteOrder = obj.noteOrder.filter((id): id is string => typeof id === 'string');
      }
      if (typeof obj.exportedAt === 'string' && !Number.isNaN(Date.parse(obj.exportedAt))) {
        exportedAt = obj.exportedAt;
      }
      if (typeof obj.theme === 'string' && VALID_THEMES.includes(obj.theme as ThemeId)) {
        theme = obj.theme as ThemeId;
      }
      if (obj.settings && typeof obj.settings === 'object') {
        settings = sanitizeAppSettings(obj.settings);
      }
      if (obj.draft && typeof obj.draft === 'object') {
        const d = obj.draft as Record<string, unknown>;
        if (typeof d.content === 'string') {
          draft = {
            title: typeof d.title === 'string' ? d.title : 'Imported Draft',
            content: d.content,
            focalNoteId: typeof d.focalNoteId === 'string' ? d.focalNoteId : null,
            sketches: sanitizeSketchesArray(d.sketches),
            updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : Date.now(),
          };
        }
      }
    }

    if (!rawNotes) {
      return {
        error: 'Invalid backup file: JSON must contain a "notes" array of cards.',
      };
    }

    const sanitized = sanitizeNotesArray(rawNotes);
    if (sanitized.length === 0) {
      return {
        error: 'No valid MentalKasten cards were found in this backup file.',
      };
    }

    const linkCount = sanitized.reduce((sum, n) => sum + n.links.length, 0);

    return {
      notes: sanitized,
      noteOrder,
      draft,
      settings,
      theme,
      exportedAt,
      linkCount,
    };
  } catch {
    return {
      error: 'Could not read this JSON file. Please select a valid MentalKasten backup.',
    };
  }
}
