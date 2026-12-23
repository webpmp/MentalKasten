import {
  BacklinkEntry,
  CardIdFormat,
  CardIdSettings,
  LinkRelationship,
  Note,
  NoteType,
  WorkbenchDraft,
} from '../types/note';

export const NOTE_TYPE_META: Record<
  NoteType,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    dotColorVar: string;
    accentColorVar: string;
    accentTextClass: string;
  }
> = {
  fleeting: {
    label: 'Fleeting',
    shortLabel: 'Fleeting',
    description: 'Quick inbox capture to process or archive',
    badgeClass: 'badge-fleeting',
    dotColorVar: 'var(--fleet-dot)',
    accentColorVar: 'var(--fleet-accent)',
    accentTextClass: 'text-[var(--fleet-fg)]',
  },
  literature: {
    label: 'Literature',
    shortLabel: 'Literature',
    description: 'Reference notes anchored to a source',
    badgeClass: 'badge-literature',
    dotColorVar: 'var(--lit-dot)',
    accentColorVar: 'var(--lit-accent)',
    accentTextClass: 'text-[var(--lit-fg)]',
  },
  permanent: {
    label: 'Permanent',
    shortLabel: 'Permanent',
    description: 'Atomic, evergreen idea in your own words',
    badgeClass: 'badge-permanent',
    dotColorVar: 'var(--perm-dot)',
    accentColorVar: 'var(--perm-accent)',
    accentTextClass: 'text-[var(--perm-accent)]',
  },
};

export const RELATIONSHIP_META: Record<
  LinkRelationship,
  {
    label: string;
    inverseLabel: string;
    colorVar: string;
    symbol: string;
  }
> = {
  related: {
    label: 'Related',
    inverseLabel: 'Related',
    colorVar: 'var(--rel-related)',
    symbol: '↔',
  },
  supports: {
    label: 'Supports',
    inverseLabel: 'Supported by',
    colorVar: 'var(--rel-related)',
    symbol: '↗',
  },
  disagrees: {
    label: 'Disagrees',
    inverseLabel: 'Challenged by',
    colorVar: 'var(--rel-related)',
    symbol: '≠',
  },
  structure: {
    label: 'Structure',
    inverseLabel: 'Indexed by',
    colorVar: 'var(--rel-structure)',
    symbol: '§',
  },
};

/**
 * Generate a timestamp Zettelkasten ID (YYYYMMDDHHmm) avoiding collisions.
 */
export function generateTimestampId(existingNotes: Note[]): string {
  const existing = new Set(existingNotes.map((n) => n.id));
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const base =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `${pad(now.getHours())}${pad(now.getMinutes())}`;

  if (!existing.has(base)) return base;

  // Append incrementing seconds or suffix if created in the same minute
  const withSec = `${base}${pad(now.getSeconds())}`;
  if (!existing.has(withSec)) return withSec;

  let counter = 1;
  while (existing.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

/**
 * Generate the next natural Folgezettel ID (e.g., 1a, 1a2, 2b, 3a).
 * If parentId is a Folgezettel ID, branches beneath it; otherwise creates next letter/number branch.
 */
export function generateFolgezettelId(existingNotes: Note[], parentId?: string): string {
  const existing = new Set(existingNotes.map((n) => n.id));

  if (parentId && /^[0-9]+[a-z0-9]*$/i.test(parentId) && parentId.length <= 6) {
    const endsWithDigit = /[0-9]$/.test(parentId);
    if (endsWithDigit) {
      for (let code = 97; code <= 122; code += 1) {
        const candidate = `${parentId}${String.fromCharCode(code)}`;
        if (!existing.has(candidate)) return candidate;
      }
    } else {
      for (let num = 1; num <= 99; num += 1) {
        const candidate = `${parentId}${num}`;
        if (!existing.has(candidate)) return candidate;
      }
    }
  }

  // Otherwise find highest root integer among short Folgezettel IDs
  let maxRoot = 0;
  for (const note of existingNotes) {
    if (note.id.length <= 6) {
      const match = note.id.match(/^(\d+)/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxRoot && n < 1000) {
          maxRoot = n;
        }
      }
    }
  }

  const nextRoot = maxRoot > 0 ? maxRoot : 1;
  // Prefer branching on current root if space exists, else start next root + 'a'
  for (let code = 97; code <= 122; code += 1) {
    const candidate = `${nextRoot}${String.fromCharCode(code)}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${nextRoot + 1}a`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Clean a user-entered prefix for prefixed sequential IDs (max 6 chars, no whitespace).
 */
export function sanitizeIdPrefix(raw: string): string {
  return raw.replace(/\s+/g, '').slice(0, 6);
}

/**
 * Generate a collision-safe zero-padded sequential ID (e.g., 0001 or A0001).
 */
export function generateSequentialId(
  existingNotes: Note[],
  prefix = '',
  digits = 4
): string {
  const existing = new Set(existingNotes.map((n) => n.id));
  const cleanPrefix = sanitizeIdPrefix(prefix);
  const safeDigits = Math.max(1, Math.min(8, Math.floor(digits) || 4));
  const pattern = new RegExp(`^${escapeRegExp(cleanPrefix)}(\\d+)$`);

  let maxNum = 0;
  for (const note of existingNotes) {
    const match = note.id.match(pattern);
    if (match) {
      const parsed = parseInt(match[1], 10);
      // Ignore 12+ digit timestamp IDs when computing bare sequential counter
      if (cleanPrefix === '' && match[1].length >= 10) continue;
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `${cleanPrefix}${String(candidateNum).padStart(safeDigits, '0')}`;
  while (existing.has(candidate)) {
    candidateNum += 1;
    candidate = `${cleanPrefix}${String(candidateNum).padStart(safeDigits, '0')}`;
  }
  return candidate;
}

export function generateNoteId(
  type: NoteType,
  existingNotes: Note[],
  parentId?: string,
  idSettings?: CardIdSettings
): string {
  if (idSettings) {
    switch (idSettings.format) {
      case 'timestamp':
        return generateTimestampId(existingNotes);
      case 'sequential':
        return generateSequentialId(existingNotes, '', idSettings.digits || 4);
      case 'prefixed': {
        const effectivePrefix = sanitizeIdPrefix(idSettings.prefix) || 'A';
        return generateSequentialId(
          existingNotes,
          effectivePrefix,
          idSettings.digits || 4
        );
      }
      case 'folgezettel':
        return generateFolgezettelId(existingNotes, parentId);
    }
  }

  if (type === 'permanent') {
    return generateFolgezettelId(existingNotes, parentId);
  }
  return generateTimestampId(existingNotes);
}

export function formatCardIdFormatLabel(idSettings: CardIdSettings): string {
  switch (idSettings.format) {
    case 'timestamp':
      return 'Timestamp (YYYYMMDDHHMM)';
    case 'sequential':
      return 'Sequential (0001)';
    case 'prefixed': {
      const effectivePrefix = sanitizeIdPrefix(idSettings.prefix) || 'A';
      return `Prefixed Sequential (${effectivePrefix}0001)`;
    }
    case 'folgezettel':
      return 'Folgezettel (1, 1a, 1a1)';
  }
}

export function formatCardIdFormatShortLabel(format: CardIdFormat): string {
  switch (format) {
    case 'timestamp':
      return 'Timestamp';
    case 'sequential':
      return 'Sequential';
    case 'prefixed':
      return 'Prefixed Sequential';
    case 'folgezettel':
      return 'Folgezettel';
  }
}

/**
 * Single-pass wiki-link rewriter so overlapping old/new IDs never collide or double-replace.
 * Updates [[oldId]] and [[oldId|Alias]] while leaving title-based [[Note Title]] links untouched.
 */
export function rewriteWikiLinksForMigration(
  text: string,
  idMap: Map<string, string>
): string {
  if (!text || !text.includes('[[')) return text;
  return text.replace(
    /\[\[([^\]|]+)(\|[^\]]+)?\]\]/g,
    (match, rawTarget: string, rawAlias?: string) => {
      const trimmedTarget = rawTarget.trim();
      const mapped = idMap.get(trimmedTarget);
      if (!mapped) return match;
      return `[[${mapped}${rawAlias ?? ''}]]`;
    }
  );
}

function allocateTimestampIdFromDate(
  timestampMs: number,
  usedIds: Set<string>
): string {
  const date = new Date(Number.isFinite(timestampMs) ? timestampMs : Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  const base =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}`;

  if (!usedIds.has(base)) return base;

  const withSec = `${base}${pad(date.getSeconds())}`;
  if (!usedIds.has(withSec)) return withSec;

  let counter = 1;
  while (usedIds.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function allocateFolgezettelIdForMigration(
  note: Note,
  idMap: Map<string, string>,
  usedIds: Set<string>,
  nextRootRef: { current: number }
): string {
  // Branch beneath an already-migrated linked note when one exists
  const preferredParentLink =
    note.links.find((l) => l.relationship === 'structure' && idMap.has(l.targetId)) ??
    note.links.find((l) => l.relationship === 'supports' && idMap.has(l.targetId)) ??
    note.links.find((l) => idMap.has(l.targetId));

  const parentNewId = preferredParentLink
    ? idMap.get(preferredParentLink.targetId)
    : undefined;

  if (parentNewId) {
    const endsWithDigit = /[0-9]$/.test(parentNewId);
    if (endsWithDigit) {
      for (let code = 97; code <= 122; code += 1) {
        const candidate = `${parentNewId}${String.fromCharCode(code)}`;
        if (!usedIds.has(candidate)) return candidate;
      }
    } else {
      for (let num = 1; num <= 99; num += 1) {
        const candidate = `${parentNewId}${num}`;
        if (!usedIds.has(candidate)) return candidate;
      }
    }
  }

  while (usedIds.has(String(nextRootRef.current))) {
    nextRootRef.current += 1;
  }
  const rootId = String(nextRootRef.current);
  nextRootRef.current += 1;
  return rootId;
}

/**
 * Deterministically migrate all existing note IDs to match the chosen CardIdSettings,
 * rewriting structured links, inline [[oldId]] / [[oldId|Alias]] citations, noteOrder,
 * selectedNoteId, and the active Workbench draft in a single atomic pass.
 */
export function migrateNoteIds(params: {
  notes: Note[];
  noteOrder: string[];
  selectedNoteId: string | null;
  draft: WorkbenchDraft;
  idSettings: CardIdSettings;
}): {
  notes: Note[];
  noteOrder: string[];
  selectedNoteId: string | null;
  draft: WorkbenchDraft;
  migratedCount: number;
} {
  const { notes, noteOrder, selectedNoteId, draft, idSettings } = params;
  if (notes.length === 0) {
    return { notes, noteOrder, selectedNoteId, draft, migratedCount: 0 };
  }

  const orderIndex = new Map<string, number>();
  noteOrder.forEach((id, idx) => orderIndex.set(id, idx));

  // Chronological deterministic order (oldest first, tie-break by persisted order)
  const sortedForAllocation = [...notes].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    const aOrd = orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const bOrd = orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return aOrd - bOrd;
  });

  const safeDigits = Math.max(1, Math.min(8, Math.floor(idSettings.digits) || 4));
  const effectivePrefix = sanitizeIdPrefix(idSettings.prefix) || 'A';
  const usedIds = new Set<string>();
  const idMap = new Map<string, string>();
  const nextRootRef = { current: 1 };

  sortedForAllocation.forEach((note, idx) => {
    let nextId: string;
    switch (idSettings.format) {
      case 'timestamp':
        nextId = allocateTimestampIdFromDate(note.createdAt, usedIds);
        break;
      case 'sequential': {
        let num = idx + 1;
        nextId = String(num).padStart(safeDigits, '0');
        while (usedIds.has(nextId)) {
          num += 1;
          nextId = String(num).padStart(safeDigits, '0');
        }
        break;
      }
      case 'prefixed': {
        let num = idx + 1;
        nextId = `${effectivePrefix}${String(num).padStart(safeDigits, '0')}`;
        while (usedIds.has(nextId)) {
          num += 1;
          nextId = `${effectivePrefix}${String(num).padStart(safeDigits, '0')}`;
        }
        break;
      }
      case 'folgezettel':
        nextId = allocateFolgezettelIdForMigration(
          note,
          idMap,
          usedIds,
          nextRootRef
        );
        break;
    }

    usedIds.add(nextId);
    idMap.set(note.id, nextId);
  });

  let migratedCount = 0;
  for (const [oldId, newId] of idMap.entries()) {
    if (oldId !== newId) migratedCount += 1;
  }

  const now = Date.now();

  const migratedNotes: Note[] = notes.map((note) => {
    const newId = idMap.get(note.id) ?? note.id;
    const nextContent = rewriteWikiLinksForMigration(note.content, idMap);
    const seenTargets = new Set<string>();
    const nextLinks = note.links
      .map((link) => ({
        targetId: idMap.get(link.targetId) ?? link.targetId,
        relationship: link.relationship,
      }))
      .filter((link) => {
        if (link.targetId === newId || seenTargets.has(link.targetId)) {
          return false;
        }
        seenTargets.add(link.targetId);
        return true;
      });

    const changed =
      newId !== note.id ||
      nextContent !== note.content ||
      nextLinks.some((l, i) => l.targetId !== note.links[i]?.targetId);

    return {
      ...note,
      id: newId,
      content: nextContent,
      links: nextLinks,
      updatedAt: changed ? now : note.updatedAt,
    };
  });

  const nextNoteOrder = noteOrder.map((oid) => idMap.get(oid) ?? oid);
  const nextSelectedNoteId = selectedNoteId
    ? idMap.get(selectedNoteId) ?? selectedNoteId
    : null;

  const nextDraftContent = rewriteWikiLinksForMigration(draft.content, idMap);
  const nextDraftFocalId = draft.focalNoteId
    ? idMap.get(draft.focalNoteId) ?? draft.focalNoteId
    : null;
  const draftChanged =
    nextDraftContent !== draft.content || nextDraftFocalId !== draft.focalNoteId;

  const nextDraft: WorkbenchDraft = draftChanged
    ? {
        ...draft,
        content: nextDraftContent,
        focalNoteId: nextDraftFocalId,
        updatedAt: now,
      }
    : draft;

  return {
    notes: migratedNotes,
    noteOrder: nextNoteOrder,
    selectedNoteId: nextSelectedNoteId,
    draft: nextDraft,
    migratedCount,
  };
}

/**
 * Normalize a tag into a clean lowercase slug without leading #.
 */
export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-');
}

/**
 * Compute all incoming backlinks pointing to a given noteId.
 */
export function getBacklinks(noteId: string, allNotes: Note[]): BacklinkEntry[] {
  const results: BacklinkEntry[] = [];
  for (const candidate of allNotes) {
    if (candidate.id === noteId) continue;
    for (const link of candidate.links) {
      if (link.targetId === noteId) {
        results.push({
          sourceNote: candidate,
          relationship: link.relationship,
        });
      }
    }
  }
  return results;
}

/**
 * Gather a note and all directly connected neighbors (both outgoing and incoming).
 */
export function getDirectCluster(
  focalNoteId: string,
  allNotes: Note[]
): {
  focal: Note | null;
  neighbors: Array<{
    note: Note;
    relationship: LinkRelationship;
    direction: 'outgoing' | 'incoming';
  }>;
} {
  const map = new Map(allNotes.map((n) => [n.id, n]));
  const focal = map.get(focalNoteId) ?? null;
  if (!focal) return { focal: null, neighbors: [] };

  const seen = new Set<string>([focal.id]);
  const neighbors: Array<{
    note: Note;
    relationship: LinkRelationship;
    direction: 'outgoing' | 'incoming';
  }> = [];

  for (const link of focal.links) {
    const target = map.get(link.targetId);
    if (target && !seen.has(target.id)) {
      seen.add(target.id);
      neighbors.push({
        note: target,
        relationship: link.relationship,
        direction: 'outgoing',
      });
    }
  }

  for (const candidate of allNotes) {
    if (seen.has(candidate.id)) continue;
    const match = candidate.links.find((l) => l.targetId === focal.id);
    if (match) {
      seen.add(candidate.id);
      neighbors.push({
        note: candidate,
        relationship: match.relationship,
        direction: 'incoming',
      });
    }
  }

  return { focal, neighbors };
}

/**
 * Sort Zettelkasten cards: respects manual noteOrder when provided,
 * falling back to natural Folgezettel ordering followed by newest timestamp IDs.
 */
export function sortNotesForDeck(notes: Note[], noteOrder?: string[]): Note[] {
  const orderMap = new Map<string, number>();
  if (noteOrder && noteOrder.length > 0) {
    noteOrder.forEach((id, idx) => orderMap.set(id, idx));
  }

  return [...notes].sort((a, b) => {
    const aPos = orderMap.get(a.id);
    const bPos = orderMap.get(b.id);
    if (aPos !== undefined && bPos !== undefined) {
      return aPos - bPos;
    }
    if (aPos !== undefined) return -1;
    if (bPos !== undefined) return 1;

    const aIsFolge = a.id.length <= 6 && /^\d/.test(a.id);
    const bIsFolge = b.id.length <= 6 && /^\d/.test(b.id);
    if (aIsFolge && bIsFolge) {
      return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' });
    }
    if (aIsFolge && !bIsFolge) return -1;
    if (!aIsFolge && bIsFolge) return 1;
    return b.updatedAt - a.updatedAt;
  });
}

export function formatShortDate(timestamp: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(timestamp));
}

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}
