# starter-monorepo

The sample Rust crate of the [starter-monorepo](https://github.com/NamesMT/starter-monorepo) repository: a small library that shows how Rust is checked and released there, beside TypeScript.

```rust
use starter_monorepo::greet;

assert_eq!(greet("Ada"), "Hello, Ada!");
assert_eq!(greet(""), "Hello, world!");
```
