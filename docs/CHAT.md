# Chat

The AI chat lives in `apps/backend-convex/chat` (model calls, persistence) and the Nuxt layer `locals/nuxt-layer-chat` (page, components, utils). Nothing else depends on it, so it can be [removed](#removing-chat).

It is made for a person, a family or a small group who host it themselves:

- Guests can chat without an account. Threads can be shared by link, for reading only or so that several people write in one at the same time.
- Threads can be renamed, branched, pinned, frozen and downloaded. A reply goes on after a reload, and the next question can be sent while it runs.
- It answers without an AI key through a [free chain](#the-hosted-free-tier). Users can add their own keys for the built-in providers, and [any compatible one](#custom-providers).

## Shape

- `POST /api/chat/stream` (a Convex HTTP action, `chat/http/chat.ts`, mounted at `/api/chat` by `convex/http.ts`) validates the turn, persists the user message, then streams the model reply back as an AI SDK UI-message stream. The bare `POST /api/chat` is a 404.
- New turns stream over HTTP. Other realtime updates (another user's message, a resumed stream) arrive through Convex subscriptions, not SSE.
- Persistence is `threads` + `messages`; attachments are Convex file storage blobs referenced from the message.

## While chatting

- The list follows a growing reply only while the reader is at its end. Scrolling up stops that, however little; going
  back to the end, the down button and sending a message start it again.
- An unsent message stays with its thread, or with the new chat, also after a reload. Its text is in `localStorage`
  (`chat/draft/<owner>/<thread>`); its files stay with the thread too, but only until the page is left.
  Drafts are kept per account like threads: those of a guest go to the account that signs in, except in
  received threads. Signing out removes the account's drafts. If a session ends by itself they stay for that account.
- A message sent while a reply runs waits above the composer and goes when that ends, or at once with **Send now**. There
  is one: another message is added to it. It is kept in the page only and belongs to the open thread, so it goes back
  to the composer, or to that thread's draft, when the reply is stopped or fails, when it is refused itself,
  and when another thread is opened, the page is left or the session ends by itself. Whether it failed is told by
  its `error`, `cutOff` or `stoppedStreamId` (`isReplyCutShort` in `app/utils/chat/chat.ts`).

- **Formulas:** `$x$` and `\(x\)` show in the line, `$$x$$` and `\[x\]` on their own. `app/utils/chat/formulas.ts` finds
  them before the Markdown is parsed and leaves code and prices alone. KaTeX is only loaded once a message has one.
  One that defines macros or has over 5000 characters shows its source, as it could freeze the page.
- **Thinking level:** the button beside the model asks it to think less or more, and the choice is kept for that
  model. Each provider gets it in its own way (`chat/utils/thinking.ts`); without a choice nothing is sent. Not every
  model takes one, and some refuse it, which shows as the provider's error. Of the hosted models only OpenRouter's does.

## Anonymous access

A thread is identified either by a signed-in user (`threads.userId`, from the verified identity) or
by a **`lockerKey`**: 32 random bytes the server creates with the thread, which the client stores and
sends with every chat, thread and message call. It is also what a share link carries. `threads:create` is unauthenticated by design so a guest can chat,
and `assertThreadAccess` then lets `lockerKey` stand in for identity.

Consequences:

- Whoever holds a guest thread's key **is** that guest. A signed-in user's thread stays theirs: with
  the link for writing others can read and write, but not edit, regenerate, rename, freeze or delete.
- The link for reading, which the share dialog offers first, carries another key: `threads.viewKey`, made when it is
  first asked for. It shows the thread with its files, also what is added later, and nothing else: only functions that pass `isReading` to
  `assertThreadAccess` accept it. A message sent there continues in a copy of the reader's own. Whoever has
  this link never learns the other key, and those who may only write never learn this one.
- **New link** in the share dialog replaces the key of the shown kind, which ends the access of everyone who has
  that link. A new link for writing also ends the one for reading, which others could have made while the thread was a guest's.
- Signing in makes the guest's own threads part of the account, but never a thread that was opened by its
  share link: that one stays with the person who shared it. The browser remembers who opened it (`received_<id>` in
  `localStorage`), so this also holds for a guest who opens a link and signs in later. The mark can't tell
  who made the thread, so your own guest thread, opened by its link on another device, is not claimed there.
- **Remove from my list** in the menu of a received thread forgets it in this browser, with its key and that mark.
  The thread itself stays, and its link opens it again.
- Signing out removes the account's threads, those it opened by a share link, and their keys from the
  browser. Other open tabs follow when they are looked at again. Guest threads and what a guest received stay. If the session ends while the site is closed, those threads stay stored, but they are
  neither shown nor opened with their saved key until their owner is signed in again. The same goes for the
  time the API cannot say who is signed in, so nothing is lost by it.
- A thread that was opened by its link before the browser marked them counts as the guest's own if it has no
  account. If it belongs to an account, it is hidden until its link is opened again.
- The per-caller rate limit uses the user or the `lockerKey`, and new threads are free, so a guest can
  get around it. `aiChatGlobal` in `chat/utils/rate-limiter.ts` limits all callers together; lower it where
  the deployment is public. The same file limits new threads, titles and upload URLs.
- A new thread's title is written by `openrouter/free` with the deployment's `OPENROUTER_API_KEY`, from
  the first 200 characters of the first message, whichever provider the user picked. Without that key the
  message itself stays the title. A title that the owner set by hand is never replaced (`threads.isRenamed`).

## Downloads

**Download thread** in a thread's menu saves its questions and answers as Markdown, without thinking and tool calls.
**Download all chats** in the settings saves the messages of the listed threads, with thinking and tool calls, as one JSON file. Both name
files by their Convex address, which works for anyone who has it, until the file is deleted.

## Tokens

The number beside a reply's model is what its provider counted, for the prompt and the reply together. A click shows both, with
what came from the provider's cache and what went into thinking. It is stored with the message (`usage`), so everyone who can read the thread sees it.
Stopped replies have none, nor do those of providers that count nothing. Custom OpenAI-compatible providers are not asked for the count, as a strict server could refuse the question; many send it anyway.

## Screen readers

- The message list is no live region: one that grows with each token is read in pieces or not at all. `useChatAnnouncements`
  instead announces that a reply is being written, then the finished reply without Markdown signs and code, up to 500 characters.
- Each message has a hidden heading with its author, to jump from one to the next.
- New controls need a name (`:aria-label`), in every language. The [accessibility tests](../apps/frontend/e2e/axe.ts) find missing
  ones, but not wrong ones.

## Users' own API keys

The server encrypts ("seals") a key that a user enters, and the browser keeps the result, which it cannot
read. Each message sends it along; the server opens it in memory, calls the provider and stores nothing.

This takes a secret of your own, another one for development than for production (`--prod`):

```sh
node -e "process.stdout.write(crypto.randomBytes(32).toString('base64'))" | pnpm -F=backend-convex exec convex env set CHAT_KEY_SECRET
```

Without the secret, a new key stays in the open page only and is gone when that is reloaded.
`pnpm run dev:auth` makes one for Convex on your machine if it has none.

- **What a sealed key is good for:** the account, provider, address and type it was entered for, until it
  expires: after 90 days, or 7 for a guest. Guests have to switch on "Remember on this device".
- **What this does not stop:** a script in the page can use a key through this server and can read one while it is
  typed. Whoever has a guest's sealed key can use it, also on another computer. Whoever runs the
  server can read all keys that are used. A spending limit at the provider helps with all of these.
- **Signing out** asks whether to remove the keys. If a session ends by itself they stay, but only work for
  that account.
- **If you lose or change the secret,** users have to enter their keys again. **If it leaks,** change it and have them make
  *new* keys at their providers: a copied sealed key can then be read.
- **Errors** are logged, streamed and stored in the thread, so `withCleanErrors` takes the key out of them.
  Wrap every model with it that you add. It cannot stop a custom provider from repeating the key in an answer.
- **Redirects** of any provider are refused, as they could take the key to another host.

The code is in `chat/utils/sealed-key.ts` and `app/utils/chat/api-keys.ts`.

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
- An endpoint can ignore the output limit it is asked for, so any reply, whoever the provider is, is cut
  off at 100,000 characters or after 5 minutes (`chat/utils/reply-limit.ts`).

The server makes these calls, so it only accepts `https://` and public host names (no IP addresses,
`localhost`, `*.local`, `*.internal`, ...). Two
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

- **Convex subscriptions, not SSE.** Following the stored reply keeps the deployment to Convex alone: no pub-sub or Redis, which matters when a person or a family hosts it themselves. SSE resume needs a pub-sub wired into `useThreadMessages`.
- **Cooperative stop.** Convex actions have no abort signal, so stop clears the message's `streamId`, and the generating action polls for that (`CANCEL_POLL_MS`) and aborts itself. `requestStop` also finalizes the message, because Convex may end the action together with its response, before the action could.
- **Messages store ordered `parts`.** An assistant reply interleaves text, reasoning and tool calls, so it is stored as the AI SDK's part list (`text`, `reasoning`, `dynamic-tool`, `step-start`) rather than a flat string plus a sibling tool array. The SDK's `convertToModelMessages` builds the prompt from it.
- **A failure is not text.** Why a reply failed (`error`) and that it ended at a limit (`cutOff`) are stored beside its `parts` and shown below them: a translated line for the kinds of errors we know (`CHAT_ERROR_CODES`), and what the provider said. Neither is copied with the answer or sent to a model. A reply that has only an error is `[no reply]` in the prompt, as some servers refuse two questions in a row. Replies from before keep the error in their text.
- **No per-part `state`.** Whether a reply is still streaming is `message.isStreaming`. A second copy inside each part would need one more write after the response ended, when Convex may already have stopped the action.
- **History window, not summarization.** The prompt has the last 40 messages, and only those are read. Deterministic and cheap; summarization would need an extra model call that can fail mid-conversation.
- **Providers get no account id and no full name.** Each question carries the nickname, or else the first name, and an id that only tells the authors of that thread apart. People with the share link see the name, not the author's id. The thread itself still carries its owner's account id (`threads.get`), which tells the site whose it is. Names in messages from before stay as they were stored.
- **Files are sent again with every turn**, also for regenerate and edit, so the user's key pays for their tokens each time. Newest first, up to 10 MiB together, which is what one message can have and what fits in the memory of a Convex action. The first file that is too much and all older ones stay out, so that a file that left does not come back and the provider's cached prompt stays usable. For each one left out, also because the model does not take it or it is gone, the model gets a note with its name and type. Files of a question that the provider refused, and all older ones, stay out too, as it would refuse all later questions; regenerate and edit of that question still send them.
- **Regenerate rewrites in place.** It replays the thread without that reply and reuses the same message row, so a regenerated turn keeps its position and id instead of appending a second answer. It calls the provider that wrote the reply, with that provider's key; a request naming another provider is refused.
- **Old content goes only when new content arrives.** Regenerate and edit mark their reply `awaitingOutput`; its first saved output discards what it replaces, in one mutation. If the provider fails, the user stops, or the action dies before that, the thread stays as it was and the error is shown as a toast. The mutation that opens the reply also refuses a second one, and a new turn is refused while an edit waits, since it would answer the text being replaced; the composer gets that message back.
- **Edit rewrites in place and drops what followed.** Editing a user message deletes every later message, because those answered text that no longer exists. Keeping them would leave the thread contradicting itself. There is no undo.
- **Nothing loads from another site before a click.** A manipulated reply could put the conversation into an address, which loading would send to a stranger. Images of other sites show as a placeholder with their host; pages, videos and audio stay collapsed. `safeMessageBody` applies this to every message, new or old.

  <details>
  <summary>Details</summary>

  - A loaded image is requested without a referrer, and its address then loads everywhere in the chat until the page is reloaded.
  - An opened page stays open in its message until it is closed. It loads once more when the reply ends, as the message is then rendered anew.
  - Only the site's own origin and inline `data:` images load by themselves. Addresses under `/api/` on it ask too, as they can redirect to another site or act on the request, such as `/api/auth/logout`. So do those under Cloudflare's `/cdn-cgi/`, whose image resizing can fetch from another site. If you add such a route elsewhere on the origin, add it to `riskyPath` in `message-body.ts`.
  - A video or audio with a source of our own stays a player, without the sources and captions of other sites.
  - What cannot show a placeholder is dropped: `srcset`, `poster`, backgrounds, link pings and references out of an SVG drawing.
  - Attachments load by themselves: their address comes from Convex storage, not from the text of a message.

  </details>

## Prompt caching

Each turn sends the history again, so providers that can reuse the unchanged start of a prompt are
asked to. `chat/utils/caching.ts` does that per provider.

The strategies are keyed on the **user-selected provider** (or a custom one's type), not on the model object: the hosted
chain wraps its members in a fallback model, so `model.provider` there names the wrapper rather
than whichever member serves the request. Getting this wrong is why the module is tested at the
wire level: a wrong marker gives no error, only a request that caches nothing.

| Provider | Mechanism | Why |
| --- | --- | --- |
| `anthropic`, custom Anthropic-compatible | Explicit markers: system message + last message | Its API caches nothing without them |
| `openai` | `promptCacheKey` = thread id | Caches implicitly already; the key only steers routing |
| `google`, `groq` | None | Cache implicitly, no marker surface |
| `openrouter` | None | Its `cache_control` is documented for Anthropic models only; our traffic is a free auto-router |
| Custom OpenAI-compatible | None | Whatever the endpoint does by itself |
| `hosted` | None | None of its models is Anthropic's |

Anthropic allows **4 markers per request** and silently discards the excess, so two are placed:
the system message (identical every turn) and the last message. The second advances each turn,
so each turn reads what the previous one stored and adds only its own part.

Two things that look right and are not:

- A *call-level* `anthropic.cacheControl` is **not** these markers. It produces a top-level
  `cache_control`, which is Anthropic's separate automatic-caching mode.
- Unknown `providerOptions` namespaces are dropped rather than forwarded, so marking the hosted
  members would be inert — they are asserted byte-clean instead.

Anthropic also has a minimum length, so nothing is cached on a short thread. The log of each finished
reply shows what was (`cacheRead=`/`cacheWrite=`); hosted models always show `cacheRead=0`.

## The hosted free tier

`H/auto/free` is the default agent and is a **fallback chain**, not one model. `HOSTED_FREE_CHAIN`
in `@local/common` holds the ordered members; the server builds them into one `ai-fallback` model
and `getAgentModel` returns it when the selection is `auto/free`.

| Order | Models | Free per day (checked 2026-12-27) | Variables |
| --- | --- | --- | --- |
| 1 | `openrouter/free` | 50 requests, for all its free models together | `OPENROUTER_API_KEY` |
| 2, 4 | `groq/gpt-oss-120b`, `groq/gpt-oss-20b` | 100 requests and 200,000 tokens each, 10 requests and 8,000 tokens a minute | `GROQ_API_KEY`, from [its console](https://console.groq.com/keys) |
| 3 | `cloudflare/gemma-4-26b` | 10,000 neurons, about 500 short messages. **On a paid Workers plan, more is billed** | `CLOUDFLARE_ACCOUNT_ID`, and as `CLOUDFLARE_AI_TOKEN` a token with only the permissions Workers AI Read and Edit ([how](https://developers.cloudflare.com/workers-ai/get-started/rest-api/)) |
| 5 | `pollinations/openai` | No key. Slow: about one reply every 45 seconds for a server, which other deployments on Convex can share | |

Set them with `pnpm -F=backend-convex exec convex env set`, for production with `--prod`. A model whose variables are missing is
skipped and not offered, so a fresh clone still answers. A real project should set at least one key: the last one is best effort and
can change or end without notice.

`ai-fallback` moves to the next member on any error before the first output. `retryAfterOutput` is off: a stream that already
emitted text cannot be retried without the user seeing two partial answers. `auto/free` takes only the attachments **every** member
takes, which is none: pick a specific model to send a file.

**Before you add another,** read its terms: many free tiers don't allow a public site. Google's Gemini may not serve visitors from
the EEA, Switzerland or the UK on its free tier, those of NVIDIA and Cohere are only for trials, and some gateways train on the messages.

## Reclaiming orphaned attachments

Attachments live in Convex file storage; the message row only holds a `storageId`. Deleting a
thread or message removes the rows but not the blobs. `messages:clearOrphanedAttachments` (daily, 00:30 UTC) collects every
referenced `storageId` and deletes stored files that are unreferenced **and** at least a day
old, because a file is uploaded before its message is sent.

## Known gaps

- **Stopping is cooperative**, so it lands within `CANCEL_POLL_MS` rather than instantly, and tokens burned inside that window are still spent.

## Why not `@ai-sdk/vue`

The chat loop is written by hand on purpose. `useChat` would need a custom transport (the body of our action is its own), and it works differently in ways that matter here:

- `regenerate()` gives the message a new id and drops the later ones. Ours rewrites one row in place.
- `stop()` only aborts in the browser, so `requestStop` would stay.
- Its state changes with every chunk, while ours is throttled to keep long replies smooth.

The response has the format the SDK reads. `readChatStream` splits it into events and trusts our own server
with their shape, so `ai` is not in the browser bundle.

## Removing chat

`node scripts/remove-chat.mjs`, then `pnpm install` and `pnpm run check`. Convex stays, with the task list demo. Commit first: the script edits files in place, and lists any edit it could not make because you changed that part.

Remove `CHAT_KEY_SECRET` from the deployment too. If it already holds chats, Convex keeps the old `threads` and `messages` data until you delete those tables in its dashboard.
