import { randomStr } from '@namesmt/utils'

export default defineNuxtPlugin({
  name: 'chat-init',
  parallel: true,
  setup: () => ({
    provide: {
      init: {
        /** Groups the threads a guest starts in this tab. */
        sessionId: `session_${Date.now()}_${randomStr(8)}`,
      },
    },
  }),
})
