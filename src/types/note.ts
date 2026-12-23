export type NoteType = 'fleeting' | 'literature' | 'permanent';

export type LinkRelationship = 'related' | 'supports' | 'disagrees' | 'structure';

export type NoteStatus = 'active' | 'archived';

export type ViewMode = 'rolodex' | 'slipbox' | 'workbench';

export type SlipBoxFilter = 'all' | 'fleeting' | 'literature' | 'permanent' | 'archived';

export interface NoteLink {
  targetId: string;
  relationship: LinkRelationship;
}

export interface NoteSketch {
  id: string;
  dataUrl: string;
  createdAt: number;
}

export interface Note {
  id: string;
  type: NoteType;
  title: string;
  content: string;
  source?: string;
  attachment?: string; // Legacy optional PNG/SVG data URL snapshot of handwritten sketch
  sketches?: NoteSketch[]; // Transparent-background drawings attached to this card
  tags: string[];
  links: NoteLink[];
  createdAt: number;
  updatedAt: number;
  status: NoteStatus;
}

export interface BacklinkEntry {
  sourceNote: Note;
  relationship: LinkRelationship;
}

export interface WorkbenchDraft {
  title: string;
  content: string;
  focalNoteId: string | null;
  sketches?: NoteSketch[];
  updatedAt: number;
}

export type PrintScope = 'all' | 'filtered' | 'permanent' | 'current';

export type PrintFormat = 'sheet-4up' | 'card-4x6' | 'card-3x5';

export type PrintOrientation = 'landscape' | 'portrait';

export interface PrintOptions {
  scope: PrintScope;
  format: PrintFormat;
  orientation: PrintOrientation;
  showLinks: boolean;
  showTags: boolean;
  showSource: boolean;
  showAttachment: boolean;
  showCropMarks: boolean;
}

export type CardIdFormat = 'timestamp' | 'sequential' | 'prefixed' | 'folgezettel';

export interface CardIdSettings {
  format: CardIdFormat;
  prefix: string;
  digits: number;
}

export interface AppSettings {
  idFormat: CardIdSettings;
}

export interface AppPersistedState {
  version: number;
  notes: Note[];
  noteOrder: string[];
  activeView: ViewMode;
  selectedNoteId: string | null;
  slipboxFilter: SlipBoxFilter;
  rolodexFilter: 'all' | NoteType;
  draft: WorkbenchDraft;
  settings: AppSettings;
}
