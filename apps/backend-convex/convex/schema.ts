import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { chatTables } from '../chat/schema'

const tasksTables = {
  tasks: defineTable({
    text: v.string(),
  }),
}

export default defineSchema({
  ...tasksTables,
  ...chatTables,
})
