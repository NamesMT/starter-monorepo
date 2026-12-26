# backend-convex

An optional backend on [Convex](https://docs.convex.dev/tutorial/), a database with server functions and live updates.

## First run

Run `pnpm -F=backend-convex dev` once by itself: it asks you to log in, or to run Convex on your machine without an account. (Through `pnpm run dev` it can't ask, and picks the second.) It then stops until these are set, because `convex/auth.config.ts` uses them:

```
CUSTOM_JWT_ISSUER=https://api.workos.com
CUSTOM_JWT_JWKS_URL=https://api.workos.com/sso/jwks/client_01JW6JMTP3CCKVBR5V7K8BT6R4
CUSTOM_JWT_CLIENT_ID=client_01JW6JMTP3CCKVBR5V7K8BT6R4
```

Set them exactly as shown, each with the command [below](#environment): guests then can use everything. For sign-in, put your own WorkOS client ID in both places. To try sign-in without WorkOS, run `pnpm run dev:auth` instead of all this: see [Local sign-in](../../docs/WORKFLOWS.md#local-sign-in).

Then also add an `aud` field with that ID to the client's **JWT Template** in the WorkOS dashboard: Convex [checks it](https://docs.convex.dev/auth/authkit/#debugging-authentication).

## Demo data

An hourly job, `clear tasks table` in `convex/crons.ts`, empties the demo's task list. Delete it before you use that table.

## Environment

Set these on the deployment with `pnpm -F=backend-convex exec convex env set <NAME> <value>`. That is the development one; add `--prod` for production.

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | Keyed member of the hosted free chain (`openrouter/free`), also writes the titles of new threads. |
| `CHAT_KEY_SECRET` | Lets browsers keep the API keys that users enter, encrypted. Without it, new ones are gone when the page is reloaded. How to make one: [`docs/CHAT.md`](../../docs/CHAT.md#users-own-api-keys). |
| `CHAT_CUSTOM_PROVIDERS` | `off` refuses providers that users add by URL. Default: `on`. |
| `CHAT_PRIVATE_PROVIDER_ORIGINS` | Origins those may have although they are not public `https://` ones, comma-separated, like `http://127.0.0.1:11434` for Ollama. See [`docs/CHAT.md`](../../docs/CHAT.md#custom-providers). |
| `CUSTOM_JWT_*` | Auth, see above. |
| `DEMO_RESET` | `true` wipes **all** threads and messages daily at 00:00 UTC, for a public demo. Applied on the next deploy. |

Users bring the keys of the other providers themselves; a key set here is not used for them.

Prompt caching needs no variable: Anthropic markers and OpenAI's cache key are derived per
request. Only Anthropic's API needs explicit markers, so caching is inert on
the keyless hosted members by design — see [`docs/CHAT.md`](../../docs/CHAT.md#prompt-caching).

The hosted free chain in `@local/common` also has **keyless** members (Pollinations, OVH) that need
no variable at all, so a deployment with no AI keys still answers. A member whose `apiKeyEnv` is
unset is skipped rather than failing the request. See [`docs/CHAT.md`](../../docs/CHAT.md#the-hosted-free-tier).

## Where code goes

Put functions in `convex/`, as usual with Convex. When a feature grows, move its code to a folder beside `convex/` and re-export the functions from there. Helpers that belong to no function or table go to `utils/`.
