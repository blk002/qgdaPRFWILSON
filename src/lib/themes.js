export const DEFAULT_THEME_ID = 'blue';
export const THEME_STORAGE_KEY = 'qg_prf_active_theme';

export const THEME_DEFINITIONS = {
  blue: {
    id: 'blue',
    name: 'Aço Noturno',
    shortName: 'Aço PRF',
    description: 'Azul tático clássico sobre ardósia escura.',
    swatch: ['#090C11', '#131822', '#38bdf8'],
    metaColorDark: '#090C11',
    metaColorLight: '#F8FAFC',
    slate: {
      50: '#f8fafc',
      100: '#f1f5f9',
      200: '#e2e8f0',
      300: '#cbd5e1',
      400: '#94a3b8',
      500: '#64748b',
      600: '#475569',
      700: '#313C52',
      800: '#222A3B',
      850: '#181E2C',
      900: '#131822',
      950: '#090C11',
    },
    sky: {
      50: '#f0f9ff',
      100: '#e0f2fe',
      200: '#bae6fd',
      300: '#7dd3fc',
      400: '#38bdf8',
      500: '#0ea5e9',
      '500-glow': 'rgba(14, 165, 233, 0.25)',
      600: '#0369a1',
      700: '#075985',
      800: '#075985',
      900: '#0c4a6e',
      950: '#082f49',
    },
  },

  graphite: {
    id: 'graphite',
    name: 'Cinza Grafite',
    shortName: 'Grafite',
    description: 'Modo escuro em tons neutros de cinza, sem azulado.',
    swatch: ['#101012', '#1B1B1F', '#D4D4D8'],
    metaColorDark: '#101012',
    metaColorLight: '#F4F4F5',
    slate: {
      50: '#fafafa',
      100: '#f4f4f5',
      200: '#e4e4e7',
      300: '#d4d4d8',
      400: '#a1a1aa',
      500: '#71717a',
      600: '#52525b',
      700: '#3f3f46',
      800: '#27272a',
      850: '#202024',
      900: '#18181b',
      950: '#101012',
    },
    sky: {
      50: '#fafafa',
      100: '#f4f4f5',
      200: '#e4e4e7',
      300: '#d4d4d8',
      400: '#e4e4e7',
      500: '#d4d4d8',
      '500-glow': 'rgba(212, 212, 216, 0.22)',
      600: '#3f3f46',
      700: '#27272a',
      800: '#1f1f23',
      900: '#18181b',
      950: '#09090b',
    },
  },

  oled: {
    id: 'oled',
    name: 'Preto OLED',
    shortName: 'OLED',
    description: 'Preto absoluto para máximo contraste em telas OLED.',
    swatch: ['#000000', '#0D0F14', '#38bdf8'],
    metaColorDark: '#000000',
    metaColorLight: '#F8FAFC',
    slate: {
      50: '#f8fafc',
      100: '#f1f5f9',
      200: '#e2e8f0',
      300: '#cbd5e1',
      400: '#9ca3af',
      500: '#6b7280',
      600: '#4b5563',
      700: '#2d3340',
      800: '#1a1e26',
      850: '#12151b',
      900: '#0B0D11',
      950: '#000000',
    },
    sky: {
      50: '#ecfeff',
      100: '#cffafe',
      200: '#a5f3fc',
      300: '#67e8f9',
      400: '#38bdf8',
      500: '#22d3ee',
      '500-glow': 'rgba(34, 211, 238, 0.28)',
      600: '#0369a1',
      700: '#075985',
      800: '#075985',
      900: '#0c4a6e',
      950: '#082f49',
    },
  },

  gold: {
    id: 'gold',
    name: 'Viatura PRF',
    shortName: 'Ouro PRF',
    description: 'Chumbo escuro inspirado na viatura com destaque dourado.',
    swatch: ['#0B0D10', '#16191F', '#f59e0b'],
    metaColorDark: '#0B0D10',
    metaColorLight: '#F9FAFB',
    slate: {
      50: '#f9fafb',
      100: '#f3f4f6',
      200: '#e5e7eb',
      300: '#d1d5db',
      400: '#9ca3af',
      500: '#6b7280',
      600: '#4b5563',
      700: '#373c47',
      800: '#262a33',
      850: '#1d2027',
      900: '#15181e',
      950: '#0b0d10',
    },
    sky: {
      50: '#fffbeb',
      100: '#fef3c7',
      200: '#fde68a',
      300: '#fcd34d',
      400: '#fbbf24',
      500: '#f59e0b',
      '500-glow': 'rgba(245, 158, 11, 0.25)',
      600: '#b45309',
      700: '#92400e',
      800: '#78350f',
      900: '#57280b',
      950: '#3b1806',
    },
  },

  forest: {
    id: 'forest',
    name: 'Operações Selva',
    shortName: 'Selva',
    description: 'Verde esmeralda tático em base mineral profunda.',
    swatch: ['#070D0B', '#101A16', '#34d399'],
    metaColorDark: '#070D0B',
    metaColorLight: '#F7FAF8',
    slate: {
      50: '#f7faf8',
      100: '#eef4f0',
      200: '#dce6e0',
      300: '#c2d1c8',
      400: '#91a499',
      500: '#64776c',
      600: '#495a50',
      700: '#2d3f35',
      800: '#1e2c24',
      850: '#16221b',
      900: '#101a15',
      950: '#070d0a',
    },
    sky: {
      50: '#ecfdf5',
      100: '#d1fae5',
      200: '#a7f3d0',
      300: '#6ee7b7',
      400: '#34d399',
      500: '#10b981',
      '500-glow': 'rgba(16, 185, 129, 0.25)',
      600: '#047857',
      700: '#065f46',
      800: '#064e3b',
      900: '#053e2f',
      950: '#022c22',
    },
  },

  purple: {
    id: 'purple',
    name: 'Noite Violeta',
    shortName: 'Violeta',
    description: 'Obsidiana arroxeada com acentos violeta de alta nitidez.',
    swatch: ['#0B0913', '#151223', '#a78bfa'],
    metaColorDark: '#0B0913',
    metaColorLight: '#FAF9FC',
    slate: {
      50: '#faf9fc',
      100: '#f3f1f8',
      200: '#e4e0ef',
      300: '#ccc6df',
      400: '#9c94b8',
      500: '#6e668a',
      600: '#524b6b',
      700: '#36304c',
      800: '#262138',
      850: '#1d192c',
      900: '#151223',
      950: '#0b0913',
    },
    sky: {
      50: '#f5f3ff',
      100: '#ede9fe',
      200: '#ddd6fe',
      300: '#c4b5fd',
      400: '#a78bfa',
      500: '#8b5cf6',
      '500-glow': 'rgba(139, 92, 246, 0.25)',
      600: '#6d28d9',
      700: '#5b21b6',
      800: '#4c1d95',
      900: '#3b1578',
      950: '#2e1065',
    },
  },

  crimson: {
    id: 'crimson',
    name: 'Carmesim Tático',
    shortName: 'Carmesim',
    description: 'Ferro escuro defumado com acento carmesim contrastado.',
    swatch: ['#0F090B', '#1B1114', '#fb7185'],
    metaColorDark: '#0F090B',
    metaColorLight: '#FCF9FA',
    slate: {
      50: '#fcf9fa',
      100: '#f6eff1',
      200: '#e9dce0',
      300: '#d5c1c7',
      400: '#a89098',
      500: '#786269',
      600: '#5a474d',
      700: '#3f2e34',
      800: '#2d2025',
      850: '#23181c',
      900: '#1b1114',
      950: '#0f090b',
    },
    sky: {
      50: '#fff1f2',
      100: '#ffe4e6',
      200: '#fecdd3',
      300: '#fda4af',
      400: '#fb7185',
      500: '#f43f5e',
      '500-glow': 'rgba(244, 63, 94, 0.25)',
      600: '#be123c',
      700: '#9f1239',
      800: '#881337',
      900: '#6b102c',
      950: '#4c0519',
    },
  },

  sepia: {
    id: 'sepia',
    name: 'Café & Papel',
    shortName: 'Café',
    description: 'Tons terrosos aconchegantes no escuro e papel no claro.',
    swatch: ['#120E0B', '#1E1813', '#f59e0b'],
    metaColorDark: '#120E0B',
    metaColorLight: '#FAF6EE',
    slate: {
      50: '#faf6ee',
      100: '#f1eadc',
      200: '#e2d8c5',
      300: '#cbbda5',
      400: '#a49580',
      500: '#736553',
      600: '#574b3c',
      700: '#3e3429',
      800: '#2d251d',
      850: '#241d16',
      900: '#1b1611',
      950: '#110d0a',
    },
    sky: {
      50: '#fffbeb',
      100: '#fef3c7',
      200: '#fde68a',
      300: '#fcd34d',
      400: '#fbbf24',
      500: '#f59e0b',
      '500-glow': 'rgba(245, 158, 11, 0.24)',
      600: '#b45309',
      700: '#92400e',
      800: '#78350f',
      900: '#59270b',
      950: '#3d1906',
    },
  },
};

export const THEME_LIST = Object.values(THEME_DEFINITIONS);

export function getThemeDefinition(themeId) {
  if (themeId && THEME_DEFINITIONS[themeId]) {
    return THEME_DEFINITIONS[themeId];
  }
  return THEME_DEFINITIONS[DEFAULT_THEME_ID];
}

export function getStoredThemeId() {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_DEFINITIONS[saved] ? saved : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function applyThemeToDocument(themeId, isDarkMode) {
  const theme = getThemeDefinition(themeId);

  if (typeof document === 'undefined') return theme;
  const root = document.documentElement;

  Object.entries(theme.slate).forEach(([shade, value]) => {
    root.style.setProperty(`--theme-slate-${shade}`, value);
  });

  Object.entries(theme.sky).forEach(([shade, value]) => {
    root.style.setProperty(`--theme-sky-${shade}`, value);
    root.style.setProperty(`--theme-blue-${shade}`, value);
  });

  root.style.setProperty('--theme-tactical-grid', theme.slate[800]);
  root.style.setProperty('--theme-tactical-card', theme.slate[900]);
  root.style.setProperty('--theme-tactical-bg', theme.slate[950]);
  root.setAttribute('data-theme', theme.id);

  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme.id);
  } catch {
    // Ignore storage errors
  }

  const darkActive =
    typeof isDarkMode === 'boolean'
      ? isDarkMode
      : root.classList.contains('dark');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', darkActive ? theme.metaColorDark : theme.metaColorLight);
  }

  return theme;
}
