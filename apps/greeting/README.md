# @namesmt/starter-greeting

A typed ESM library for Node.js 22 and newer. After installing the package, import its named export.

```ts
import { greet } from '@namesmt/starter-greeting'

console.log(greet('Ada')) // Hello, Ada!
console.log(greet()) // Hello, world!
```

Names are trimmed. Empty or whitespace-only names use the default greeting.

From the workspace root, run `pnpm -F @namesmt/starter-greeting run check`. To inspect the npm package, run `npm pack --dry-run` in this directory. The prepack hook builds the JavaScript and declarations.
