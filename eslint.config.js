import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['_site/**', 'vendor/**', 'node_modules/**', 'cdn/**', 'test-results/**', 'playwright-report/**', '.jekyll-cache/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  { files: ['assets/js/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['assets/js/theme-init.js'], languageOptions: { sourceType: 'script' }, rules: { 'no-var': 'off' } },
  { files: ['server/**/*.js', 'scripts/**/*.mjs', 'tests/**/*.js', '*.config.js'], languageOptions: { globals: globals.node } },
  { files: ['edge/**/*.js', 'functions/**/*.js'], languageOptions: { globals: globals.worker } },
  { files: ['tests/e2e/**/*.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
