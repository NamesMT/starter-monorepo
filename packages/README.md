# Packages

Packages published to npm or crates.io. Each has its own version, changelog and release.

| Directory | Published as | |
| --- | --- | --- |
| [sample-npm](./sample-npm/README.md) | `@namesmt/starter-monorepo` on npm | ESM library with TypeScript declarations |
| [sample-npm-depends](./sample-npm-depends/README.md) | `@namesmt/starter-sample-npm-depends` on npm | A command that uses `sample-npm` |
| [sample-rust](./sample-rust/README.md) | `starter-monorepo` on crates.io | Rust library |

[tsdown](https://tsdown.dev/) builds the npm packages, [publint](https://publint.dev/) then checks what would be published, and [Vitest](https://vitest.dev/) tests behaviour and types. Cargo does all of that for the crate; without [Rust](https://rustup.rs/), its checks are skipped.

## Add a package

1. Copy the sample that fits: `cp -r packages/sample-npm packages/my-lib`
2. In its `package.json`, change `name`, `description` and `repository.directory`, and set `version` to `0.0.0`. Delete its `CHANGELOG.md` if it has one, and rewrite its README.
3. Run `pnpm install`.

Another package here uses it with `"<name>": "workspace:^"` in its dependencies. That resolves to `dist`: `sample-npm-depends` points `paths` in `tsconfig.json` at the source for its types, and its `turbo.json` builds the library before the tests.

`pnpm exec turbo run test --filter=<name>` tests one package, and first builds the ones it needs.

## Another language

Any folder here can hold another language: give it a `package.json` whose scripts call its tools, and `pnpm run check` includes it.

For another Rust crate, copy `packages/sample-rust` and add the new folder to `members` in the root `Cargo.toml`. The crates share one `Cargo.lock` and one `target` folder there, but each keeps a `version` of its own, because they are released separately. Change the names, descriptions and versions in its `Cargo.toml` and `package.json`, and rewrite the README, whose examples are tests too. Then run `cargo check` there and `pnpm install`. Its `package.json` stays `"private": true`, which only means that npm doesn't get it. `scripts/cargo.mjs` skips the work where Rust is not installed, except on GitHub. So a crate that other packages build on must call `cargo` directly: otherwise their build goes on without it. For formatting, run `cargo fmt`: `pnpm run lint:fix` is only ESLint.

`rust-toolchain.toml` pins the version of Rust, and rustup downloads it at the first use.

A crate that uses another one here names both its `path` and its `version`. Before a release that this `version` excludes, widen it, like `">=0.1, <0.3"` for 0.2.0: with one `Cargo.lock` for all, the release otherwise stops.

For other tools, write their commands as the `lint`, `test` and `build` scripts, and install them in `quickcheck.yml` and `release.yml` in `.github/workflows` if GitHub's runners don't have them. In a `turbo.json` like the one of `sample-rust`, name what a build writes as `outputs`, or turn the cache off.

## Remove a sample

Delete its folder and its row in the table above. Then run `node scripts/workspace-yaml.mjs`, which removes versions that nothing uses any more, `pnpm install` and `pnpm run check`. Search for its name to find leftovers in the docs. `sample-npm-depends` needs `sample-npm`, so remove that one last.

- **Only Rust:** delete both npm samples, and what the docs say about tsdown, publint and Vitest. pnpm, Turborepo and ESLint stay, because they run the checks.
- **No Rust:** also delete the root `Cargo.toml`, `Cargo.lock` and `rust-toolchain.toml`; `scripts/cargo.mjs`; `rust:install` in the root `package.json` and `turbo.json`; `rust` in `.vscode` and `.devcontainer`; and `target` in the ignore files. If you keep other packages, also the crate steps in `release.yml` with `CARGO_REGISTRY_TOKEN`, and `crate` in `scripts/release-target.mjs` and `scripts/verify-release.mjs`.

## Release a package

Releases run from **Actions → Release → Run workflow** ([`release.yml`](../.github/workflows/release.yml)), one package per run, or from a terminal:

```sh
gh workflow run release.yml -f package=sample-rust -f version=0.1.0 -f dry-run=true
```

`package` is the name in `package.json`. The workflow runs `check`, then [`repo-release`](https://github.com/NamesMT/repo-release) writes the package's `CHANGELOG.md`, bumps its version, commits, tags `<package>@<version>`, pushes, creates the GitHub release and publishes. A push to `main` publishes nothing.

Leave the version empty to bump it from the commits, or give a higher one without a leading `v`. **dry-run** prints the changelog and every step, and changes nothing. A package with `"private": true` and no crate gets a changelog, tag and GitHub release, but is never published. Release a package before the ones that depend on it.

### The first time

Both registries can trust this workflow, so no token is stored. crates.io only offers that for a crate that exists, and npm may ask for the same. So publish the first version yourself:

1. Try **dry-run** with a version such as `0.1.0`.
2. Run the workflow with that version and **publish** unchecked. Then check out the new tag and run `pnpm install`.
3. In the package's directory, publish once:
   - npm: `pnpm publish --access public --no-git-checks`, after `npm login`
   - crates.io: `cargo publish`, after `cargo login` with a [token](https://crates.io/settings/tokens). The account needs a verified e-mail address.
4. Set your GitHub owner, repository and `release.yml` as the trusted publisher: [on npmjs.com](https://docs.npmjs.com/trusted-publishers/) in the package's settings, [on crates.io](https://crates.io/docs/trusted-publishing) in the crate's.

From then on, run the workflow with **publish** checked. A version can never be replaced on either registry.

### If only the upload failed

Look on the registry for the version first, and on npm for pending approvals; indexing takes a while. Then run the workflow for the same package and its current version, with **publish**, **publish-only** and **dry-run** checked. Uncheck **dry-run** to upload. npm gets prereleases under the `next` tag.

The retry needs the GitHub release, its tag and an unpublished version, and refuses if any file other than `release.yml` changed since that tag.
