import process from 'node:process'
import { parseEnvFile } from '@local/common/src/utils/env'
import { objectPick } from '@namesmt/utils'
import { resolve } from 'pathe'

export async function getConvexEnvs() {
  // `dev:noConvex` doesn't start the deployment that an earlier `dev` may have set up.
  const envs: any = process.env.SKIP_CONVEX
    ? {}
    : await parseEnvFile(resolve(import.meta.dirname, '.env.local')).catch(() => ({}))
  return objectPick(envs, ['CONVEX_DEPLOYMENT', 'CONVEX_URL', 'CONVEX_SITE_URL'])
}
