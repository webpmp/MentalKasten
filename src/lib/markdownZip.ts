import { Note, WorkbenchDraft } from '../types/note';

interface ZipFileEntry {
  name: string;
  content: Uint8Array;
  modified: Date;
}

// Standard IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Create a standards-compliant Store-mode (method 0) ZIP archive Blob with UTF-8 filenames.
 */
function buildZipBlob(entries: ZipFileEntry[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.content;
    const checksum = crc32(data);
    const { dosTime, dosDate } = toDosTimeDate(entry.modified);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: store
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((part) => part.buffer as ArrayBuffer),
    ...centralParts.map((part) => part.buffer as ArrayBuffer),
    eocd.buffer as ArrayBuffer,
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

function sanitizeFilenameSegment(raw: string, maxLen = 56): string {
  return raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .replace(/\.+$/, '')
    .trim();
}

function formatNoteAsMarkdown(note: Note): string {
  const lines: string[] = ['---'];
  lines.push(`id: ${JSON.stringify(note.id)}`);
  lines.push(`type: ${note.type}`);
  lines.push(`status: ${note.status}`);
  lines.push(`title: ${JSON.stringify(note.title || 'Untitled Note')}`);
  if (note.source) {
    lines.push(`source: ${JSON.stringify(note.source)}`);
  }
  lines.push(`created: ${JSON.stringify(new Date(note.createdAt).toISOString())}`);
  lines.push(`updated: ${JSON.stringify(new Date(note.updatedAt).toISOString())}`);

  if (note.tags.length > 0) {
    lines.push('tags:');
    for (const tag of note.tags) {
      lines.push(`  - ${JSON.stringify(tag)}`);
    }
  } else {
    lines.push('tags: []');
  }

  if (note.links.length > 0) {
    lines.push('links:');
    for (const link of note.links) {
      lines.push(`  - target: ${JSON.stringify(link.targetId)}`);
      lines.push(`    relationship: ${link.relationship}`);
    }
  } else {
    lines.push('links: []');
  }

  lines.push('---', '');
  lines.push(`# ${note.title || 'Untitled Note'}`, '');
  if (note.source) {
    lines.push(`*Source: ${note.source}*`, '');
  }
  if (note.content.trim()) {
    lines.push(note.content.trim(), '');
  }

  return lines.join('\n');
}

/**
 * Package all MentalKasten notes (and active Workbench draft if non-empty) as plain
 * Markdown files with YAML frontmatter inside a downloadable .zip archive.
 */
export function buildMarkdownZipBlob(
  notes: Note[],
  draft?: WorkbenchDraft
): Blob {
  const encoder = new TextEncoder();
  const entries: ZipFileEntry[] = [];
  const usedNames = new Set<string>();

  const allocateName = (base: string): string => {
    const cleanBase = base || 'note';
    let candidate = `${cleanBase}.md`;
    let suffix = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${cleanBase} (${suffix}).md`;
      suffix += 1;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  };

  for (const note of notes) {
    const idPart = sanitizeFilenameSegment(note.id, 24) || 'card';
    const titlePart = sanitizeFilenameSegment(note.title || 'Untitled', 48);
    const filename = allocateName(titlePart ? `${idPart} - ${titlePart}` : idPart);
    entries.push({
      name: filename,
      content: encoder.encode(formatNoteAsMarkdown(note)),
      modified: new Date(note.updatedAt || note.createdAt || Date.now()),
    });
  }

  if (draft && (draft.title.trim() || draft.content.trim())) {
    const draftTitle = draft.title.trim() || 'Workbench Draft';
    const draftBody = [
      '---',
      `title: ${JSON.stringify(draftTitle)}`,
      'type: workbench-draft',
      `updated: ${JSON.stringify(new Date(draft.updatedAt || Date.now()).toISOString())}`,
      '---',
      '',
      `# ${draftTitle}`,
      '',
      draft.content.trim(),
      '',
    ].join('\n');

    entries.push({
      name: allocateName(`Workbench - ${sanitizeFilenameSegment(draftTitle, 44)}`),
      content: encoder.encode(draftBody),
      modified: new Date(draft.updatedAt || Date.now()),
    });
  }

  return buildZipBlob(entries);
}
