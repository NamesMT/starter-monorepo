import { throttle } from 'kontroll'
import { describe, expect, it } from 'vitest'

/**
 * Concurrent chat streams in one isolate each save through a throttle. Every message needs its own
 * key: with a shared one, a stream's text is never saved and its `pending` flag stays set.
 *
 * The action itself needs a deployment, so this uses the real library with the same call shape.
 */
describe('save throttle keying', () => {
  function makeStream(key: string) {
    const saved: string[] = []
    let pending = false
    return {
      saved,
      get pending() {
        return pending
      },
      save(label: string) {
        pending = true
        throttle(
          50,
          async () => {
            await new Promise(resolve => setTimeout(resolve, 5))
            saved.push(label)
            pending = false
          },
          { trailing: true, key },
        )
      },
    }
  }

  it('keeps both streams saving when keyed per message', async () => {
    const a = makeStream('message_a')
    const b = makeStream('message_b')

    a.save('a1')
    b.save('b1')
    a.save('a2')
    b.save('b2')

    await new Promise(resolve => setTimeout(resolve, 300))

    expect(a.saved.at(-1)).toBe('a2')
    expect(b.saved.at(-1)).toBe('b2')
    // The dropped-callback bug also leaves this stuck.
    expect(a.pending).toBe(false)
    expect(b.pending).toBe(false)
  })
})
