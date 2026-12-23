export type ThemeId = 'archival' | 'monochrome' | 'coastal';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  subtitle: string;
  canvasPreview: string;
  swatches: {
    permanent: string;
    literature: string;
    fleeting: string;
  };
}

export const THEME_OPTIONS: ThemeDefinition[] = [
  {
    id: 'archival',
    name: 'Warm Archival',
    subtitle: 'Paper linen, sage, slate & terracotta',
    canvasPreview: '#F7F5F2',
    swatches: {
      permanent: '#2F4F48',
      literature: '#384E63',
      fleeting: '#8A5636',
    },
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    subtitle: 'Minimal ink with restrained teal accent',
    canvasPreview: '#F8F9FA',
    swatches: {
      permanent: '#111827',
      literature: '#6B7280',
      fleeting: '#9CA3AF',
    },
  },
  {
    id: 'coastal',
    name: 'Coastal Muted',
    subtitle: 'Cool airy teal, steel blue & plum',
    canvasPreview: '#F6F7F8',
    swatches: {
      permanent: '#1E5F5E',
      literature: '#435A70',
      fleeting: '#6D4C64',
    },
  },
];

const THEME_STORAGE_KEY = 'mentalkasten_theme_v1';
const VALID_THEMES: ThemeId[] = ['archival', 'monochrome', 'coastal'];

export function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && VALID_THEMES.includes(raw as ThemeId)) {
      return raw as ThemeId;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'archival';
}

export function applyAndSaveTheme(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
}

// Apply immediately on module evaluation to prevent initial theme flash
if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', loadSavedTheme());
}
