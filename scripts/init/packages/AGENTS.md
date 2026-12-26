# AGENTS.md

A pnpm workspace of npm packages and Rust crates, run by Turborepo.

## Commands

```sh
pnpm install
pnpm run lint:fix     # fix what ESLint can fix, everywhere
pnpm run quickcheck   # lint and types
pnpm run check        # also tests, build and publint: CI and the release run this
pnpm exec turbo run test --filter=<name>   # one package; also build, lint, test:types
```

## Structure

- `packages/*`: the published packages. How to add, remove and release one, and how to add Rust or another language: [`packages/README.md`](./packages/README.md).
- `locals/tsconfig`: the shared `base.tsconfig.json`, never published. Other shared code that isn't published goes in `locals/*` as `@local/<name>` with `"private": true`.
- `scripts/release-target.mjs` checks a release before it runs, and `scripts/verify-release.mjs` tests that. `scripts/workspace-yaml.mjs` removes versions from the catalog that nothing uses any more.

## Conventions

- Versions of dependencies are in the catalog in `pnpm-workspace.yaml`; packages use `"catalog:"`.
- What a package imports at runtime belongs in its `dependencies`. tsdown bundles `devDependencies` that the source imports.
- `exports` in `package.json` names the files that tsdown writes to `dist`. publint checks them after each build.
- Scripts that need Rust, also those of npm packages that import a crate, run through `scripts/with-rust.mjs`, which skips them where Rust is not installed.
- Tests are Vitest, next to the source. Assert public types with `expectTypeOf`: `test:types` checks them.
- Releases are manual, through the `release` workflow: never add a `push` trigger to it.
- Conventional commits: `type(scope): subject`. Changelogs and versions are derived from them.
