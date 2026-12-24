# Chat

The AI chat lives in `apps/backend-convex/chat` (model calls, persistence) and the Nuxt layer `locals/nuxt-layer-chat` (page, components, utils). Nothing else depends on it, so it can be [removed](#removing-chat).

## Shape

- `POST /api/chat/stream` (a Convex HTTP action, `chat/http/chat.ts`, mounted at `/api/chat` by `convex/http.ts`) validates the turn, persists the user message, then streams the model reply back as an AI SDK UI-message stream. The bare `POST /api/chat` is a 404.
- New turns stream over HTTP. Other realtime updates (another user's message, a resumed stream) arrive through Convex subscriptions, not SSE.
- Persistence is `threads` + `messages`; attachments are Convex file storage blobs referenced from the message.

## Anonymous access

A thread is identified either by a signed-in user (`threads.userId`, from the verified identity) or
by a **`lockerKey`**: 32 random bytes the server creates with the thread, which the client stores and
sends with every chat, thread and message call. It is also what a share link carries. `threads:create` is unauthenticated by design so a guest can chat,
and `assertThreadAccess` then lets `lockerKey` stand in for identity.

Consequences:

- Whoever holds a guest thread's key **is** that guest. A signed-in user's thread stays theirs: with
  its share link others can read and write, but not edit, regenerate, freeze or delete. **New link** in
  the share dialog replaces the key, which ends the access of everyone who has the old link.
- The per-caller rate limit uses the user or the `lockerKey`, and new threads are free, so a guest can
  get around it. `aiChatGlobal` in `chat/utils/rate-limiter.ts` limits all callers together; lower it where
  the deployment is public. The same file limits new threads, titles and upload URLs.
- A new thread's title is written by `openrouter/free` with the deployment's `OPENROUTER_API_KEY`, from
  the first 200 characters of the first message, whichever provider the user picked. Without that key the
  message itself stays the title.

## Custom providers

Besides the built-in providers, a request can name an OpenAI- or Anthropic-compatible endpoint of the
user's own: `provider: "custom:<id>"` with `custom: { type, baseURL }`. The server stores neither the
address nor the key, only the provider id and the model. They stay in the browser that added the provider,
so a reply can only be regenerated there; anywhere else, edit the question to answer it with another model.

- The base URL can be the vendor's (`https://api.example.com/v1`) or a whole endpoint. Without a version,
  `/v1` is added.
- The key may be empty. It is sent as `Authorization: Bearer` (OpenAI) or `x-api-key` (Anthropic); a
  gateway for Anthropic models that only takes a bearer token is not supported.
- An Anthropic-compatible model the SDK doesn't know gets at most 4096 output tokens, unless the model's
  settings say otherwise.
- An endpoint can ignore the output limit it is asked for, so any reply, whoever the provider is, ends with a
  note at 100,000 characters or after 5 minutes (`chat/utils/reply-limit.ts`).

The server makes these calls, so it only accepts `https://` and public host names (no IP addresses,
`localhost`, `*.local`, `*.internal`, ...) and follows no redirects. Two
[environment variables](../apps/backend-convex/README.md#environment) change that:

- `CHAT_CUSTOM_PROVIDERS=off` turns them off. The settings still offer them; sending is refused.
- `CHAT_PRIVATE_PROVIDER_ORIGINS` lists exact origins to allow anyway, for a server in your own network:
  `http://127.0.0.1:11434,http://host.docker.internal:11434` for Ollama. Convex cloud cannot reach such an
  address. **Every guest of the chat can then use that server**, limited only by `aiChatGlobal`.

Convex cannot look up where a host name leads, so a public name that points to a private address gets
through. The target then still needs a valid certificate for that name. If you host Convex yourself in a
network where that matters, send its requests through a filtering proxy (`--convex-http-proxy`) or turn
custom providers off.

## Deliberate choices

These are tradeoffs, not oversights — change them knowingly.

- **Convex subscriptions, not SSE.** Following the stored reply keeps the deployment to Convex alone: no pub-sub or Redis, which matters for the self-host/family use this template targets. SSE resume needs a pub-sub wired into `useThreadMessages`.
- **Cooperative stop.** Convex actions have no abort signal, so stop clears the message's `streamId`, and the generating action polls for that (`CANCEL_POLL_MS`) and aborts itself. `requestStop` finalizes the message, because aborting ends the HTTP response and the action's post-abort `onEnd` work is not guaranteed to survive that teardown — relying on it left `isStreaming` set and the client following a reply that never ended.
- **Messages store ordered `parts`.** An assistant reply interleaves text, reasoning and tool calls, so it is stored as the AI SDK's part list (`text`, `reasoning`, `dynamic-tool`, `step-start`) rather than a flat string plus a sibling tool array. That is the shape the SDK's `convertToModelMessages` expects, which is now what builds the prompt.
- **No per-part `state`.** Whether a reply is still streaming is `message.isStreaming`. Keeping a second copy inside each part needed a final write to beat Convex tearing the action down as the response ended, and it lost that race.
- **History window, not summarization.** The prompt has the last 40 messages, and only those are read. Deterministic and cheap; summarization would need an extra model call that can fail mid-conversation.
- **Regenerate rewrites in place.** It replays the thread without that reply and reuses the same message row, so a regenerated turn keeps its position and id instead of appending a second answer. It calls the provider that wrote the reply, with that provider's key; a request naming another provider is refused.
- **Old content goes only when new content arrives.** Regenerate and edit mark their reply `awaitingOutput`; its first saved output discards what it replaces, in one mutation. If the provider fails, the user stops, or the action dies before that, the thread stays as it was and the error is shown as a toast. The mutation that opens the reply also refuses a second one, and a new turn is refused while an edit waits, since it would answer the text being replaced; the composer gets that message back.
- **Edit rewrites in place and drops what followed.** Editing a user message deletes every later message, because those answered text that no longer exists. Keeping them would leave the thread contradicting itself. There is no undo.

## Prompt caching

Without markers every turn of a thread re-sends the whole history window at full input price,
even though each turn's prompt is a superset of the previous one. `chat/utils/caching.ts` wires the
per-provider mechanism.

The strategies are keyed on the **user-selected provider** (or a custom one's type), not on the model object: the hosted
chain wraps its members in a fallback model, so `model.provider` there names the wrapper rather
than whichever member serves the request. Getting this wrong is why the module is tested at the
wire level — cache configuration fails *silently*. A marker on a prefix a provider does not
cache, in the wrong `providerOptions` namespace, or below the provider's minimum prefix length
produces a perfectly successful request that simply never caches anything.

| Provider | Mechanism | Why |
| --- | --- | --- |
| `anthropic`, custom Anthropic-compatible | Explicit markers: system message + last message | Its API caches nothing without them |
| `openai` | `promptCacheKey` = thread id | Caches implicitly already; the key only steers routing |
| `google`, `groq` | None | Cache implicitly, no marker surface |
| `openrouter` | None | Its `cache_control` is documented for Anthropic models only; our traffic is a free auto-router |
| Custom OpenAI-compatible | None | Whatever the endpoint does by itself |
| `hosted` | None | A metered free OpenRouter model plus two keyless OpenAI-compatible endpoints — none is Anthropic |

Anthropic allows **4 markers per request** and silently discards the excess, so two are placed:
the system message (identical every turn) and the last message. The second advances each turn,
which is what makes the cache incremental — the previous turn's marked prefix is a prefix of
this turn's request, so it is read back and only the new tail is written.

Two things that look right and are not, both verified against the requests providers build:

- A *call-level* `anthropic.cacheControl` is **not** these markers. It produces a top-level
  `cache_control`, which is Anthropic's separate automatic-caching mode.
- Unknown `providerOptions` namespaces are dropped rather than forwarded, so marking the keyless
  members would be inert — they are asserted byte-clean instead.

A marker is not a promise of an entry: Anthropic enforces a minimum prefix length, so on a short
thread the markers are accepted and cache nothing. That degrades to the previous uncached
behaviour rather than failing. Cache accounting is logged on the `finish` chunk
(`cacheRead=`/`cacheWrite=`), because it is the only evidence caching engaged — verified live
against the hosted path, which correctly reports `cacheRead=0` since its members cannot cache.

## The hosted free tier

`H/auto/free` is the default agent and is a **fallback chain**, not one model. `HOSTED_FREE_CHAIN`
in `@local/common` holds the ordered members; the server builds them into one `ai-fallback` model
and `getAgentModel` returns it when the selection is `auto/free`.

Order matters and is deliberate:

1. `openrouter/free` — metered, best quality, tried first while its budget lasts.
2. `pollinations/openai` — **keyless**, so it keeps answering once a metered key is spent.
3. `ovh/llama-3.3-70b` — **keyless**, a second independent provider.

`ai-fallback` moves to the next member on a retryable error (429, 5xx, auth) and returns to the
top after a cooldown. `retryAfterOutput` is off: a stream that already emitted text cannot be
retried without the user seeing two partial answers.

### Why keyless members rather than more OpenRouter models

OpenRouter's free allowance is **account-wide, not per-model** — 50 requests/day for the whole
account, shared by every `:free` model (verified against `/api/v1/key`:
`free_model_daily_requests: { used, limit: 50 }`). Adding more `:free` models there adds no
capacity. Additional capacity has to come from a different provider, which is why the chain
includes keyless endpoints that need no credential at all.

OVH offers no tools here, and is rate-limited to
2 requests/minute per IP, which is why it sits last and why a retryable 429 is what the failover
is for.

`auto/free` takes only the attachments **every** member takes, which is none: pick a specific model to
send a file. Tools are offered whenever the answering member can use them, so OVH may answer without.

The keyless members are best effort: they can change or disappear without notice. A real project should
set `OPENROUTER_API_KEY`.

Entries declare an optional `apiKeyEnv`. A missing key skips that member rather than failing the
request, so a fresh clone with no provider keys still answers from the keyless members.

## Reclaiming orphaned attachments

Attachments live in Convex file storage; the message row only holds a `storageId`. Deleting a
thread or message removes the rows but not the blobs, so without a sweep they stay stored and billed
forever. `messages:clearOrphanedAttachments` (daily, 00:30 UTC) collects every
referenced `storageId` and deletes stored files that are unreferenced **and** at least a day
old. The age guard matters: an upload and its message row are two steps, so a freshly uploaded
blob that has not been attached yet looks exactly like an orphan.

## Known gaps

- **Stopping is cooperative**, so it lands within `CANCEL_POLL_MS` rather than instantly, and tokens burned inside that window are still spent.
- **Attachment bytes are sent once.** `toUiMessage` emits no file parts, so an attachment reaches
  the model on the turn it was sent and is absent from every later turn's prompt — a follow-up
  question about an image is answered from text alone. Fixing it means re-reading each referenced
  blob into the prompt (cost, and a stored file can disappear), which is a deliberate tradeoff
  rather than an oversight.

## Why not `@ai-sdk/vue`

The chat loop is written by hand on purpose. When this was last checked, `useChat` would have needed
a custom transport (the body of our action is its own), and it works differently in ways that matter here:

- `regenerate()` gives the message a new id and drops the later ones. Ours rewrites one row in place.
- `stop()` only aborts in the browser, so `requestStop` would stay.
- Its state changes with every chunk, while ours is throttled to keep long replies smooth.

The response has the format the SDK reads. `readChatStream` splits it into events and trusts our own server
with their shape, so `ai` is not in the browser bundle.

## Removing chat

`node scripts/remove-chat.mjs`, then `pnpm install` and `pnpm run check`. Convex stays, with the task list demo. Commit first: the script edits files in place, and lists any edit it could not make because you changed that part.

On a deployment that already holds chats, Convex keeps the old `threads` and `messages` data until you delete those tables in its dashboard.
