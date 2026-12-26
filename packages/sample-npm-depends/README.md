# @namesmt/starter-sample-npm-depends

A sample command for Node.js 22 and newer that uses two other packages of the same repository: [`sample-npm`](../sample-npm/README.md) in TypeScript, and [`sample-rust`](../sample-rust/README.md) in Rust, as WebAssembly.

```sh
greet "Ada Lovelace"
greet --help
greet -- -h
```

The first command prints:

```
╭──────────────────────╮
│ Hello, Ada Lovelace! │
╰──────────────────────╯
```

Use `--` before a name that starts with a dash. Invalid options and extra names exit with status 1.

Here, `"@namesmt/starter-monorepo": "workspace:^"` is the package next door. In a release it becomes a normal range such as `^0.1.0`, so release `sample-npm` first. `sample-rust` is part of the built command instead.
