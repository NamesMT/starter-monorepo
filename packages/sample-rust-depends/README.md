# starter-monorepo-depends

A sample command that uses another crate of the same repository, [`sample-rust`](https://github.com/NamesMT/starter-monorepo/tree/main/packages/sample-rust).

```sh
$ cargo run -- "Ada Lovelace"
╭──────────────────────╮
│ Hello, Ada Lovelace! │
╰──────────────────────╯
```

In `Cargo.toml`, `path` is the crate next door, and `version` is what the published command gets from crates.io. So release `sample-rust` first.
