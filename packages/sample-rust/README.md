# starter-monorepo

The sample Rust crate of the [starter-monorepo](https://github.com/NamesMT/starter-monorepo) repository: a small library that shows how Rust is checked and released there, and used from both Rust and TypeScript.

```rust
use starter_monorepo::{frame, greet};

assert_eq!(greet(""), "Hello, world!");
assert_eq!(frame(&greet("Ada")), "\
╭─────────────╮
│ Hello, Ada! │
╰─────────────╯");
```

The feature `wasm` is for the packages in the repository that import this one from JavaScript.
