import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const inexact = ['log', 'log2', 'log10', 'log1p', 'exp', 'expm1', 'pow', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'atan2', 'sinh', 'cosh', 'tanh', 'cbrt', 'hypot']

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/.next-*/**', '**/.wrangler/**', '**/.turbo/**', '**/.data/**',
    '**/test-results/**', '**/playwright-report/**', '**/next-env.d.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  { files: ['apps/web/src/**/*.{ts,tsx}'], ...reactHooks.configs.flat['recommended-latest'] },
  { files: ['apps/web/src/**/*.{ts,tsx}'], rules: { 'react-hooks/set-state-in-effect': 'off' } },
  {
    // The rules must give the same answer on every computer, so nothing here may
    // depend on the clock, the platform or another package.
    files: ['packages/sim/src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: '^[^.]', message: 'The rules have no dependencies.' }] }],
      'no-restricted-globals': ['error', 'Date', 'performance', 'crypto', 'window', 'document', 'process', 'setTimeout', 'setInterval'],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator in rng.ts.' },
        ...inexact.map((property) => ({ object: 'Math', property, message: 'Results may differ between browsers.' }))],
      'no-restricted-syntax': ['error', { selector: "BinaryExpression[operator='**']", message: 'Use plain multiplication.' }],
    },
  },
)
