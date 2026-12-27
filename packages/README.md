# Packages

Packages published to npm or crates.io. Each has its own version, changelog and release.

| Directory | Published as | |
| --- | --- | --- |
| [sample-npm](./sample-npm/README.md) | `@namesmt/starter-monorepo` on npm | ESM library with TypeScript declarations |
| [sample-npm-depends](./sample-npm-depends/README.md) | `@namesmt/starter-monorepo-depends` on npm | A command that uses `sample-npm` and `sample-rust` |
| [sample-rust](./sample-rust/README.md) | `starter-monorepo` on crates.io | Rust library, also for TypeScript |
| [sample-rust-depends](./sample-rust-depends/README.md) | `starter-monorepo-depends` on crates.io | The same command in Rust |

[tsdown](https://tsdown.dev/) builds the npm packages, [publint](https://publint.dev/) then checks what would be published, and [Vitest](https://vitest.dev/) tests behaviour and types. Cargo does all of that for the crates. Without [Rust](https://rustup.rs/), what needs it is skipped.

## Add a package

1. Copy the sample that fits: `cp -r packages/sample-npm packages/my-lib`
2. In its `package.json`, change `name`, `description` and `repository.directory`, and set `version` to `0.0.0`. Delete its `CHANGELOG.md` if it has one, and rewrite its README.
3. Run `pnpm install`.

Another package here uses it with `"<name>": "workspace:^"` in its dependencies. That resolves to `dist`: `sample-npm-depends` points `paths` in `tsconfig.json` at the source for its types, and its `turbo.json` builds the library before the tests.

`pnpm exec turbo run test --filter=<name>` tests one package, and first builds the ones it needs.

## Another language

Any folder here can hold another language: give it a `package.json` whose scripts call its tools, and `pnpm run check` includes it.

For another Rust crate, copy `packages/sample-rust` and add the new folder to `members` in the root `Cargo.toml`. The crates share one `Cargo.lock` and one `target` folder there, but each keeps a `version` of its own, because they are released separately. Change the names, descriptions and versions in its `Cargo.toml` and `package.json`, and rewrite the README, whose examples are tests too. Then run `cargo check` there, which updates `Cargo.lock`, and `pnpm install`. Its `package.json` stays `"private": true`, which only means that npm doesn't get it. For formatting, run `cargo fmt`: `pnpm run lint:fix` is only ESLint.

Scripts that need Rust run through `scripts/with-rust.mjs`, which skips them where Rust is not installed, except on GitHub. If Rust is required in your project, call the commands directly.

`rust-toolchain.toml` pins the version of Rust and adds WebAssembly. [rustup](https://rustup.rs/) downloads both at the first use; Rust from elsewhere may lack them.

If your crates also have to build with an older Rust: `trim-paths` in the root `Cargo.toml` stops an older Cargo, such as 1.88, at every command. Remove it there and pass it to the release build, with the pinned version: `cargo build --release --config 'profile.release.trim-paths="all"'`.

A crate that uses another one here names both its `path` and its `version`. Before a release that this `version` excludes, widen it, like `">=0.1, <0.3"` for 0.2.0: with one `Cargo.lock` for all, the release otherwise stops. Raise it when the crate needs something newer: a release doesn't do that.

For other tools, write their commands as the `lint`, `test` and `build` scripts, and install them in `quickcheck.yml` and `release.yml` in `.github/workflows` if GitHub's runners don't have them. In a `turbo.json` like the one of `sample-rust`, name what a build writes as `outputs`, or turn the cache off.

## Use Rust from TypeScript

Start from a copy of `sample-npm-depends`, which does this:

```ts
import { greet } from '@namesmt/starter-monorepo' // TypeScript
import { frame } from 'sample-rust' // Rust

console.log(frame(greet('Ada')))
```

- `build-wasm.mjs` in `sample-rust` compiles the crate to WebAssembly. [wasm-bindgen](https://wasm-bindgen.github.io/wasm-bindgen/) writes the JavaScript and types around it, for the functions marked with `wasm_bindgen` in `src/lib.rs`. Its first run also builds that tool, which takes a minute.
- `"sample-rust": "workspace:*"` is a dev dependency, because npm doesn't have the crate: tsdown bundles it, and `tsdown.config.ts` copies the `.wasm` file. Users of the npm package don't need Rust.
- `turbo.json` builds the crate before the types and tests, and `prepack` before publishing. The scripts run through `scripts/with-rust.mjs`, like those of the crate. After a change in Rust, `pnpm exec turbo run test --filter=<name>` does it all.
- The module is for Node. For a browser, change `--target` in `build-wasm.mjs` to `web`, and call its `init()` first.

## Remove a sample

Delete its folder and its row in the table above, and for a crate its line in `members` in the root `Cargo.toml`. Then run `cargo check`, which updates `Cargo.lock`, `node scripts/workspace-yaml.mjs`, which removes versions that nothing uses any more, `pnpm install`, `pnpm run lint:fix` and `pnpm run check`. Search for its name to find leftovers in the docs. Remove the `-depends` ones first, because they need the others.

- **Only Rust:** delete both npm samples, the `build` script, `build-wasm.mjs`, and the feature `wasm` with `wasm-bindgen` of `sample-rust`, `targets` in `rust-toolchain.toml`, and what the docs say about tsdown, publint and Vitest. pnpm, Turborepo and ESLint stay, because they run the checks.
- **No Rust:** delete both Rust samples; no `cargo check` then. In `sample-npm-depends`, remove `frame` from `src` with its expected output, `copy` in `tsdown.config.ts`, `sample-rust` and `with-rust.mjs` in `package.json`, and all but `dependsOn` of `test` in `turbo.json`. Also delete the root `Cargo.toml`, `Cargo.lock` and `rust-toolchain.toml`; `scripts/with-rust.mjs`; `rust:install` in the root `package.json` and `turbo.json`; `rust` in `.vscode` and `.devcontainer`; and `target` in the ignore files. If you keep other packages, also the crate steps in `release.yml` with `CARGO_REGISTRY_TOKEN`, and `crate` in `scripts/release-target.mjs` and `scripts/verify-release.mjs`.

## Release a package

Releases run from **Actions → Release → Run workflow** ([`release.yml`](../.github/workflows/release.yml)), one package per run, or from a terminal:

```sh
gh workflow run release.yml -f package=sample-rust -f version=0.1.0 -f dry-run=true
```

`package` is the name in `package.json`. The workflow runs `check`, then [`repo-release`](https://github.com/NamesMT/repo-release) writes the package's `CHANGELOG.md`, bumps its version, commits, tags `<package>@<version>`, pushes, creates the GitHub release and publishes. A push to `main` publishes nothing.

Leave the version empty to bump it from the commits, or give a higher one without a leading `v`. **dry-run** prints the changelog and every step, and changes nothing. A package with `"private": true` and no crate gets a changelog, tag and GitHub release, but is never published. Release a package before the ones that depend on it. You can start the next release while one runs, but GitHub keeps only one waiting.

### The first time

Both registries can trust this workflow, so no token is stored. crates.io only offers that for a crate that exists, and npm may ask for the same. So publish the first version yourself:

1. Try **dry-run** with a version such as `0.1.0`.
2. Run the workflow with that version and **publish** unchecked. Then check out the new tag, and run `pnpm install` and `pnpm exec turbo run build --filter=<package>`.
3. In the package's directory, publish once:
   - npm: `pnpm publish --access public --no-git-checks`, after `npm login`
   - crates.io: `cargo publish`, after `cargo login` with a [token](https://crates.io/settings/tokens). The account needs a verified e-mail address.
4. Set your GitHub owner, repository and `release.yml` as the trusted publisher:
   - npm: `npx npm@latest trust github <package> --file release.yml --repo <owner>/<repository> --allow-publish`, or in the [package's settings](https://docs.npmjs.com/trusted-publishers/)
   - crates.io: in the [crate's settings](https://crates.io/docs/trusted-publishing)

From then on, run the workflow with **publish** checked. A version can never be replaced on either registry.

### If only the upload failed

Look on the registry for the version first, and on npm for pending approvals; indexing takes a while. Then run the workflow for the same package and its current version, with **publish**, **publish-only** and **dry-run** checked. Uncheck **dry-run** to upload. npm gets prereleases under the `next` tag.

The retry needs the GitHub release, its tag and an unpublished version, and refuses if any file other than `release.yml` changed since that tag.
