/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/features/trading-core/**/*.{js,jsx,ts,tsx}'],
  corePlugins: {
    // OLD's pages keep their own reset; the module ships a scoped mini-reset.
    preflight: false,
    // The container plugin emits an unprefixed `.container`; unused here.
    container: false,
  },
  // Prefix + !important so utilities only apply inside the module scope.
  important: '.tc-root',
  // OLD toggles `data-theme` on <html> (tradewise_theme localStorage key).
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        page: 'var(--color-bg-page)',
        surface: {
          DEFAULT: 'var(--color-bg-surface)',
          2: 'var(--color-bg-surface-2)',
        },
        elevated: 'var(--color-bg-elevated)',
        footer: 'var(--color-bg-footer)',
        primary: 'var(--color-text-primary)',
        secondary: 'var(--color-text-secondary)',
        muted: 'var(--color-text-muted)',
        default: 'var(--color-border-default)',
        divider: {
          DEFAULT: 'var(--color-divider)',
          dashed: 'var(--color-divider-dashed)',
        },
        brand: 'var(--color-btn-primary-bg)',
        'on-accent': 'var(--color-text-on-accent)',
        'on-avatar': 'var(--color-text-on-avatar)',
        'btn-secondary-border': 'var(--color-btn-secondary-border)',
        tint: {
          bg: 'var(--color-btn-tint-bg)',
          text: 'var(--color-btn-tint-text)',
        },
        success: {
          DEFAULT: 'var(--color-success)',
          bg: 'var(--color-success-bg)',
          text: 'var(--color-success-text)',
        },
        danger: {
          DEFAULT: 'var(--color-danger)',
          bg: 'var(--color-danger-bg)',
          text: 'var(--color-danger-text)',
        },
        warning: 'var(--color-warning)',
        'link-alt': 'var(--color-link-alt)',
        focus: 'var(--color-focus)',
        hover: 'var(--color-state-hover)',
        pressed: 'var(--color-state-pressed)',
        pill: {
          selected: 'var(--color-state-selected-pill)',
        },
        input: {
          bg: 'var(--color-input-bg)',
          border: 'var(--color-input-border)',
        },
        chart: {
          up: 'var(--color-chart-up)',
          down: 'var(--color-chart-down)',
          grid: 'var(--color-chart-grid)',
          bg: 'var(--color-chart-bg)',
          1: 'var(--color-chart-series-1)',
          2: 'var(--color-chart-series-2)',
          3: 'var(--color-chart-series-3)',
          4: 'var(--color-chart-series-4)',
          5: 'var(--color-chart-series-5)',
          6: 'var(--color-chart-series-6)',
          7: 'var(--color-chart-series-7)',
          8: 'var(--color-chart-series-8)',
        },
        scrim: 'var(--color-scrim)',
        avatar: 'var(--color-avatar-bg)',
      },
      borderColor: {
        DEFAULT: 'var(--color-border-default)',
      },
      borderRadius: {
        xs: '6px',
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '20px',
        pill: '999px',
      },
      boxShadow: {
        popover: 'var(--shadow-popover)',
      },
      fontFamily: {
        sans: [
          'Inter',
          'DM Sans',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        display: [
          'Inter',
          'DM Sans',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      fontSize: {
        display: ['36px', { lineHeight: '44px', fontWeight: '600' }],
        h1: ['28px', { lineHeight: '36px', fontWeight: '600' }],
        h2: ['24px', { lineHeight: '32px', fontWeight: '600' }],
        h3: ['20px', { lineHeight: '28px', fontWeight: '600' }],
        h4: ['18px', { lineHeight: '24px', fontWeight: '600' }],
        'body-l': ['16px', { lineHeight: '24px' }],
        body: ['14px', { lineHeight: '20px' }],
        'body-s': ['13px', { lineHeight: '18px' }],
        caption: ['12px', { lineHeight: '16px', fontWeight: '500' }],
        overline: ['12px', { lineHeight: '16px', fontWeight: '600', letterSpacing: '0.12em' }],
      },
      maxWidth: {
        container: '1036px',
      },
    },
  },
  plugins: [],
};
