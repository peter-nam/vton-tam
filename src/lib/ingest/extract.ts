import * as cheerio from 'cheerio'
import type { CheerioAPI } from 'cheerio'

import type { ParsedCategory, ParsedProduct } from '@/lib/wardrobe/types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any

function safeUrl(u: string): URL | null {
  try {
    return new URL(u)
  } catch {
    return null
  }
}

function absolutize(u: string, base: URL | null): string | null {
  try {
    return new URL(u, base ?? undefined).toString()
  } catch {
    return null
  }
}

function metaContent($: CheerioAPI, selector: string): string | null {
  const v = $(selector).attr('content')
  return v ? v.trim() : null
}

function collectJsonLd($: CheerioAPI): Json[] {
  const out: Json[] = []
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text()
    if (!raw) return
    try {
      const parsed = JSON.parse(raw)
      const items = Array.isArray(parsed) ? parsed : [parsed]
      for (const item of items) {
        if (item && Array.isArray(item['@graph'])) out.push(...item['@graph'])
        else out.push(item)
      }
    } catch {
      // ignore malformed JSON-LD blocks
    }
  })
  return out
}

function hasType(node: Json, type: string): boolean {
  const t = node?.['@type']
  if (typeof t === 'string') return t === type
  if (Array.isArray(t)) return t.includes(type)
  return false
}

function findProduct(nodes: Json[]): Json | null {
  return nodes.find((n) => hasType(n, 'Product')) ?? null
}

function firstOffer(offers: Json): Json | null {
  if (!offers) return null
  return Array.isArray(offers) ? (offers[0] ?? null) : offers
}

function guessCategory(text: string): ParsedCategory {
  const t = text.toLowerCase()
  if (
    /\b(jacket|coat|blazer|parka|overcoat|trench|windbreaker|puffer|gilet|outerwear)\b/.test(t)
  ) {
    return 'outerwear'
  }
  if (
    /\b(jean|jeans|pant|pants|trouser|trousers|short|shorts|skirt|legging|leggings|chino|chinos|jogger|joggers|sweatpant|sweatpants)\b/.test(t)
  ) {
    return 'bottom'
  }
  return 'top'
}

export function extractProduct(html: string, baseUrl: string): ParsedProduct {
  const $ = cheerio.load(html)
  const base = safeUrl(baseUrl)

  const images: string[] = []
  const pushImg = (u?: string | null) => {
    if (!u) return
    const abs = absolutize(u.trim(), base)
    if (abs && !images.includes(abs)) images.push(abs)
  }

  $(
    'meta[property="og:image"], meta[property="og:image:url"], meta[property="og:image:secure_url"]',
  ).each((_, el) => pushImg($(el).attr('content')))
  pushImg(metaContent($, 'meta[name="twitter:image"]'))
  pushImg($('link[rel="image_src"]').attr('href') ?? null)

  const product = findProduct(collectJsonLd($))

  let name: string | null =
    metaContent($, 'meta[property="og:title"]') ??
    ($('title').first().text().trim() || null)
  let price: number | null = null
  let currency: string | null = null
  let colorway: string | null = null

  if (product) {
    if (typeof product.name === 'string') name = product.name.trim()
    const imgs = product.image
    if (typeof imgs === 'string') pushImg(imgs)
    else if (Array.isArray(imgs))
      imgs.forEach((i: Json) => pushImg(typeof i === 'string' ? i : i?.url))
    else if (imgs && typeof imgs === 'object') pushImg(imgs.url)

    if (typeof product.color === 'string') colorway = product.color

    const offer = firstOffer(product.offers)
    if (offer) {
      const p = offer.price ?? offer.lowPrice
      if (p != null && !Number.isNaN(Number(p))) price = Number(p)
      if (typeof offer.priceCurrency === 'string') currency = offer.priceCurrency
    }
  }

  if (price == null) {
    const m =
      metaContent($, 'meta[property="product:price:amount"]') ??
      metaContent($, 'meta[property="og:price:amount"]')
    if (m && !Number.isNaN(Number(m))) price = Number(m)
  }
  if (!currency) {
    currency =
      metaContent($, 'meta[property="product:price:currency"]') ??
      metaContent($, 'meta[property="og:price:currency"]')
  }

  const breadcrumb = $('[class*="breadcrumb"]').first().text().replace(/\s+/g, ' ').trim()
  const category = guessCategory(`${name ?? ''} ${breadcrumb}`)

  const store =
    metaContent($, 'meta[property="og:site_name"]') ??
    (base ? base.hostname.replace(/^www\./, '') : null)

  return { images, name, price, currency, colorway, store, category }
}
