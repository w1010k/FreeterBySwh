import base from '../../eslint.config.mjs';

const electronMessage = 'Only src/main/infra and src/main/index.ts use electron: the rest must run in unit tests without it. Add a port.';

export default [
  ...base,
  {
    languageOptions: {
      globals: {
        node: 'readonly'
      }
    }
  },
  {
    ignores: ['infra/**', 'index.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [{ name: 'electron', message: electronMessage }],
        patterns: [{ group: ['electron/*'], message: electronMessage }],
      }],
    },
  }
];
