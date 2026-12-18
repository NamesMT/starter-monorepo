# @namesmt/starter-greeting-cli

A standalone Node.js 22+ command. After installing the package, run

```sh
greet "Ada Lovelace"
greet --help
greet -- -h
```

The first command prints `Hello, Ada Lovelace!`. Use `--` before a name that starts with a dash. Invalid options and extra names exit with status 1.

From the workspace root, run `pnpm -F @namesmt/starter-greeting-cli run check`. The build bundles the sibling greeting library from source. Rebuild and release the CLI to pick up library changes. The library and CLI have independent versions.
