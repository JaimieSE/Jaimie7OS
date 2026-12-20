import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'playwright-report', 'test-results', 'graphify-out'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-syntax': ['error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Render user content as text (SECURITY.md).' },
        { selector: "MemberExpression[property.name='innerHTML']", message: 'Use textContent (SECURITY.md).' }],
      'no-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['src/pwa/sw.template.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  // Layers (ARCHITECTURE.md): core knows nothing of the shell or apps; apps use core services, not shell internals.
  {
    files: ['src/core/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/shell', '**/shell/**', '**/apps', '**/apps/**'], message: 'core/ must not depend on the shell or apps.' }] }],
    },
  },
  {
    files: ['src/apps/**/*.{ts,tsx}'],
    // Keyboard Shortcuts lists the shell's own menus, so it alone reads them.
    ignores: ['**/*.test.{ts,tsx}', 'src/apps/Shortcuts/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['**/shell', '**/shell/**'], message: 'Apps use core services (core/dialogs, core/windows, core/filesystem), not shell internals.' }] }],
    },
  },
);
