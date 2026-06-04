import { lookup } from 'node:dns/promises'

const MAX_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 10_000
const MAX_REDIRECTS = 5
// A realistic browser UA: many retailers 403 obvious-bot User-Agents.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])

export class FetchError extends Error {}

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map(Number)
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return nums
}

function isPrivateIpv4(ip: string): boolean {
  const p = ipv4Parts(ip)
  if (!p) return false
  const [a, b] = p
  if (a === 0 || a === 127) return true // this-host / loopback
  if (a === 10) return true
  if (a === 169 && b === 254) return true // link-local incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a >= 224) return true // multicast / reserved
  return false
}

export function isPrivateIp(ip: string): boolean {
  const addr = ip.toLowerCase()
  if (addr === '::1' || addr === '::') return true
  if (addr.startsWith('fe80') || addr.startsWith('fc') || addr.startsWith('fd')) return true
  if (addr.startsWith('ff')) return true // multicast
  const mapped = addr.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateIpv4(mapped[1])
  if (addr.includes('.')) return isPrivateIpv4(addr)
  return false
}

async function assertPublicHost(host: string) {
  let results
  try {
    results = await lookup(host, { all: true })
  } catch {
    throw new FetchError('Could not resolve that address.')
  }
  if (results.length === 0) throw new FetchError('Could not resolve that address.')
  for (const { address } of results) {
    if (isPrivateIp(address)) {
      throw new FetchError('That URL points to a private or internal address.')
    }
  }
}

// SSRF-guarded fetch: http(s) only, no private/internal IPs, redirects followed
// manually and re-validated per hop, bounded time. Caller reads the body.
async function guardedFetch(rawUrl: string, accept: string): Promise<Response> {
  let current: URL
  try {
    current = new URL(rawUrl)
  } catch {
    throw new FetchError('Enter a valid URL.')
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (current.protocol !== 'http:' && current.protocol !== 'https:') {
      throw new FetchError('Only http(s) URLs are supported.')
    }
    await assertPublicHost(current.hostname)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    let res: Response
    try {
      res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': UA,
          accept,
          'accept-language': 'en-US,en;q=0.9',
        },
      })
    } catch {
      throw new FetchError('Could not fetch that URL.')
    } finally {
      clearTimeout(timer)
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      if (!location) throw new FetchError('Could not fetch that URL.')
      current = new URL(location, current)
      continue
    }
    if (!res.ok) throw new FetchError('That URL returned an error.')
    return res
  }

  throw new FetchError('Too many redirects.')
}

export async function fetchProductPage(rawUrl: string): Promise<{ html: string }> {
  const res = await guardedFetch(
    rawUrl,
    'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  )
  const len = Number(res.headers.get('content-length') ?? '0')
  if (len && len > MAX_BYTES) throw new FetchError('That page is too large.')
  const html = await res.text()
  if (html.length > MAX_BYTES) throw new FetchError('That page is too large.')
  return { html }
}

export async function fetchImage(
  rawUrl: string,
): Promise<{ data: ArrayBuffer; contentType: string }> {
  const res = await guardedFetch(rawUrl, 'image/*')
  const rawType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const contentType = IMAGE_TYPES.has(rawType) ? rawType : 'image/jpeg'
  const len = Number(res.headers.get('content-length') ?? '0')
  if (len && len > MAX_BYTES) throw new FetchError('That image is too large.')
  const data = await res.arrayBuffer()
  if (data.byteLength === 0) throw new FetchError('That image could not be downloaded.')
  if (data.byteLength > MAX_BYTES) throw new FetchError('That image is too large.')
  return { data, contentType }
}
