# @namesmt/starter-greeting

A typed ESM library for Node.js 22 and newer. After installing the package, import its named export.

```ts
import { greet } from '@namesmt/starter-greeting'

console.log(greet('Ada')) // Hello, Ada!
console.log(greet()) // Hello, world!
```

Names are trimmed. Empty or whitespace-only names use the default greeting.

To see what npm would get, run `pnpm pack --dry-run` in this directory. It builds the JavaScript and declarations first.
