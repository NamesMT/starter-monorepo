# One library, two entry points

Run from the workspace root after installing dependencies.

```sh
pnpm -F @local/greeting run build
pnpm -F @local/greeting exec node dist/cli.js "Ada Lovelace"
pnpm -F @local/greeting run check
```

The CLI prints `Hello, Ada Lovelace!`. Use `--help` for usage or `--` before a name starting with a dash. Invalid arguments exit with status 1.

The package exports the compiled library and its declarations. Only the `greet` executable parses arguments. To try the library from this directory after building, run

```sh
node --input-type=module -e "import { greet } from '@local/greeting'; console.log(greet('Ada'))"
```

To use it in a sibling workspace, add `"@local/greeting": "workspace:*"` to that package's dependencies and run `pnpm install`. Build the library before the first type check. Turbo builds dependencies first during a workspace build.

The example is private and independent of the demo apps. To remove it, delete `locals/greeting`, remove its README listing and run `pnpm install` from the root.
