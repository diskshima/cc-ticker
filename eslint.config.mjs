// Flat config replacing tslint.json. Each rule below is a port of the tslint
// rule this project enabled; the tslint name is noted where ESLint spells it
// differently.
//
// It sits at the repository root because ESLint only lints files under its
// config's directory, and `scripts/` lives outside the `functions` package.
// The repository has no root package, so the devDependencies installed by
// `functions/package.json` are loaded through it.
import { createRequire } from 'node:module';

const functionsRequire = createRequire(new URL('./functions/package.json', import.meta.url));
const tseslint = functionsRequire('@typescript-eslint/eslint-plugin');
const tsParser = functionsRequire('@typescript-eslint/parser');

// Rules that answer from syntax alone.
const syntacticRules = {
  '@typescript-eslint/adjacent-overload-signatures': 'error',
  'no-sequences': 'error', // ban-comma-operator
  '@typescript-eslint/no-namespace': 'error',
  'no-param-reassign': 'error', // no-parameter-reassignment
  '@typescript-eslint/triple-slash-reference': 'error', // no-reference
  'no-cond-assign': ['error', 'always'], // no-conditional-assignment
  'no-new-wrappers': 'error', // no-construct
  'constructor-super': 'error', // no-duplicate-super
  'no-duplicate-case': 'error', // no-duplicate-switch-case
  'no-redeclare': 'error', // no-duplicate-variable, check-parameters
  '@typescript-eslint/no-shadow': 'error', // no-shadowed-variable
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-invalid-this': 'error',
  'no-unsafe-finally': 'error',
  'no-duplicate-imports': 'error',
  '@typescript-eslint/no-empty-object-type': 'warn', // no-empty-interface
  'no-var': 'warn', // no-var-keyword
  eqeqeq: 'warn', // triple-equals
  '@typescript-eslint/prefer-for-of': 'warn',
  '@typescript-eslint/unified-signatures': 'warn',
  'prefer-const': 'warn',
  'comma-dangle': ['warn', { // trailing-comma
    arrays: 'always-multiline',
    objects: 'always-multiline',
    imports: 'always-multiline',
    exports: 'always-multiline',
    functions: 'always-multiline',
  }],
  // Dropped from the port, with the invariant each one covered:
  // - label-position: tslint deprecated it, and ESLint has no equivalent.
  // - no-implicit-dependencies and no-import-side-effect need
  //   eslint-plugin-import, an extra plugin. `npm run build` already fails on
  //   an import that does not resolve.
};

// Rules that need the checker, so they run only where a tsconfig covers the
// file.
const typedRules = {
  '@typescript-eslint/no-unnecessary-type-assertion': 'error',
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/only-throw-error': 'error', // no-string-throw
  '@typescript-eslint/no-confusing-void-expression': ['error', { // no-void-expression
    ignoreArrowShorthand: true,
  }],
};

// tslint's warning-level style rules, applied to plain JavaScript too.
const javaScriptRules = {
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-var': 'warn',
  eqeqeq: 'warn',
  'prefer-const': 'warn',
};

export default [
  { ignores: ['functions/lib/**'] },
  {
    files: ['functions/src/**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: new URL('./functions/', import.meta.url).pathname,
      },
    },
    plugins: { '@typescript-eslint': tseslint },
    rules: { ...syntacticRules, ...typedRules },
  },
  {
    // scripts/ has no tsconfig, so the checker-backed rules cannot run there.
    files: ['scripts/**/*.ts'],
    languageOptions: { parser: tsParser },
    plugins: { '@typescript-eslint': tseslint },
    rules: syntacticRules,
  },
  {
    files: ['functions/test/**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs' },
    rules: javaScriptRules,
  },
];
