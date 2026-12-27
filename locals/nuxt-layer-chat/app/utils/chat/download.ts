import type { ChatPart, ChatReplyError } from '@local/common/src/chat'
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import type { ConvexClient, ConvexHttpClient } from 'convex/browser'
import { chatErrorKey, getMessageText } from '@local/common/src/chat'
import { api } from 'backend-convex/convex/_generated/api'
import { getLockerKey } from './utils'

type Translate = (key: string) => string

interface DownloadedMessage {
  role: 'user' | 'assistant'
  model: string
  parts: ChatPart[]
  context?: { from?: string }
  error?: ChatReplyError
  attachments?: { name: string, url: string | null }[]
}

/** The questions and answers, without thinking and tool calls. */
export function threadToMarkdown(title: string, messages: DownloadedMessage[], ts: Translate) {
  const sections = messages.map(({ role, model, parts, context, error, attachments = [] }) => [
    `## ${role === 'user'
      ? context?.from || ts('pages.chat.userLabel')
      : `${ts('pages.chat.aiLabel')} (${model})`}`,
    getMessageText(parts).trim(),
    error && `> ${ts(chatErrorKey(error))}`,
    attachments.map(({ name, url }) => url
      ? `- [${name.replace(/[[\]\\]/g, '\\$&')}](${url})`
      : `- ${name}`).join('\n'),
  ])

  return `${[
    `# ${title}`,
    ...sections.flat(),
  ].filter(Boolean).join('\n\n')}\n`
}

/** A name that every system accepts, as titles can have any character. */
export function toFileName(title: string) {
  // eslint-disable-next-line no-control-regex
  const name = Array.from(title.replace(/[\u0000-\u001F\s"*/:<>?\\|]+/g, ' ').replace(/^[\s.]+/, '')).slice(0, 80).join('').trim()
  return name || 'chat'
}

function saveFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Not at once: some browsers only start reading it now.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function fetchMessages(convex: ConvexClient | ConvexHttpClient, threadId: Doc<'threads'>['_id']) {
  return convex.query(api.messages.listByThread, {
    threadId,
    lockerKey: getLockerKey(threadId),
  })
}

export async function downloadThread(convex: ConvexClient | ConvexHttpClient, { _id, title }: Pick<Doc<'threads'>, '_id' | 'title'>, ts: Translate) {
  const messages = await fetchMessages(convex, _id)
  saveFile(`${toFileName(title)}.md`, threadToMarkdown(title, messages, ts), 'text/markdown')
}

/** The messages of these threads as JSON, with thinking and tool calls. Returns how many threads could not be read. */
export async function downloadThreads(convex: ConvexClient | ConvexHttpClient, threads: Pick<Doc<'threads'>, '_id' | 'title' | 'timestamp'>[]) {
  const downloaded: object[] = []
  // One after another, as there can be hundreds.
  for (const { _id, title, timestamp } of threads) {
    const messages = await fetchMessages(convex, _id).catch(() => undefined)
    if (!messages)
      continue

    downloaded.push({
      title,
      updatedAt: new Date(timestamp).toISOString(),
      messages: messages.map(({ role, context, provider, model, timestamp, parts, error, cutOff, usage, attachments }) => ({
        role,
        from: context?.from,
        ...role === 'assistant' && { provider, model },
        createdAt: new Date(timestamp).toISOString(),
        parts,
        error,
        cutOff,
        tokens: usage,
        attachments: attachments?.map(({ name, type, size, url }) => ({ name, type, size, url })),
      })),
    })
  }

  if (downloaded.length)
    saveFile(`chats-${new Date().toISOString().slice(0, 10)}.json`, `${JSON.stringify(downloaded, null, 2)}\n`, 'application/json')
  return threads.length - downloaded.length
}
