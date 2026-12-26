import { env } from 'std-env'

/** The site's origin from `FRONTEND_URL`, written as browsers send it: without a slash at the end. */
export const siteOrigin = readSiteOrigin()

/** Only reports a bad value: the app has to run without sign-in. */
function readSiteOrigin() {
  if (!env.FRONTEND_URL)
    return undefined

  const url = URL.parse(env.FRONTEND_URL)
  // Without `https://`, a host with a port parses too, with "null" as its origin.
  if (!url || !/^https?:$/.test(url.protocol)) {
    console.error('FRONTEND_URL is not an address like https://app.example.com: sign-in and calls from a site on another host will not work')
    return undefined
  }

  if (url.href !== `${url.origin}/`)
    console.error(`FRONTEND_URL should be only the origin of the site, using ${url.origin}`)
  return url.origin
}

/** Appended, not resolved, so that no path can leave the site. */
export function siteUrl(path = '/') {
  return new URL(`${siteOrigin}${path.startsWith('/')
    ? ''
    : '/'}${path}`)
}
