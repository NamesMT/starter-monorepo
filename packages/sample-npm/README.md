# @namesmt/starter-monorepo

The sample npm package of the [starter-monorepo](https://github.com/NamesMT/starter-monorepo) repository: a small typed ESM library that shows how packages are built, tested and released there.

```ts
import { greet } from '@namesmt/starter-monorepo'

console.log(greet('Ada')) // Hello, Ada!
console.log(greet()) // Hello, world!
```

Names are trimmed. Empty or whitespace-only names use the default greeting.

To see what npm would get, run `pnpm pack --dry-run` in this directory. It builds the JavaScript and declarations first.
