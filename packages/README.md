# Packages

Packages published to npm. Each has its own version, changelog and release.

| Directory | Package | Output |
| --- | --- | --- |
| [greeting](./greeting/README.md) | `@namesmt/starter-greeting` | ESM library with TypeScript declarations |
| [greeting-cli](./greeting-cli/README.md) | `@namesmt/starter-greeting-cli` | Standalone `greet` executable |

[tsdown](https://tsdown.dev/) builds them, [publint](https://publint.dev/) then checks what would be published, and [Vitest](https://vitest.dev/) tests behaviour and types.

The CLI bundles the library from source, so either can be released first. Release the CLI again to include later library fixes.

## Add a package

1. Copy the sample that fits: `cp -r packages/greeting packages/my-lib`
2. In its `package.json`, change `name`, `description` and `repository.directory`, and set `version` to `0.0.0`. Delete its `CHANGELOG.md` if it has one, and rewrite its README.
3. Run `pnpm install`.

Another package here uses it with `"<name>": "workspace:*"` in its dependencies. That resolves to `dist`, so build the library first, or point `paths` in `tsconfig.json` at its source and bundle it, as `greeting-cli` does.

`pnpm -F <name> build` and `pnpm -F <name> test` run one package's tasks.

## Release a package

Releases run from **Actions → Release → Run workflow** ([`release.yml`](../.github/workflows/release.yml)), one package per run. The workflow runs `check`, then [`repo-release`](https://github.com/namesmt/repo-release) writes the package's `CHANGELOG.md`, bumps its version, commits, tags `<package>@<version>`, pushes, creates the GitHub release and publishes to npm. A push to `main` publishes nothing.

The first time:

1. Preview with **dry-run** and an explicit version such as `0.1.0`. This checks the npm tarball and prints the changelog, and changes nothing.
2. If npm wants the package to exist before you can set it up: run the workflow with **publish** unchecked, then check out the new tag, run `pnpm install`, and in the package's directory run `pnpm publish --access public --no-git-checks` once.
3. On npmjs.com, set the package's [trusted publisher](https://docs.npmjs.com/trusted-publishers/): your GitHub owner and repository, and `release.yml`. No npm token is needed after that.

From then on, run the workflow with **publish** checked. Leave the version empty to bump it from the commits, or give a higher one without a leading `v`. `pnpm run release:check <package> [version]` checks a version beforehand.

A package with `"private": true` gets a changelog, tag and GitHub release, but is never published.

### If only the npm upload failed

Look on npm for the version and for pending approvals first; indexing takes a while. Then run the workflow for the same package and its current version, with **publish**, **publish-only** and **dry-run** checked. Uncheck **dry-run** to upload. Prereleases use the `next` tag.

The retry needs the GitHub release, its tag and an unpublished version, and refuses if any file other than `release.yml` changed since that tag.
