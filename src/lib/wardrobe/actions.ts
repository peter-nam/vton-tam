'use server'

import { revalidatePath } from 'next/cache'

import { requireUser } from '@/lib/auth/dal'
import { createClient } from '@/lib/supabase/server'
import { extractProduct } from '@/lib/ingest/extract'
import { fetchImage, fetchProductPage, FetchError } from '@/lib/ingest/fetch'
import type { ParseState, SaveState } from '@/lib/wardrobe/types'

const CATEGORIES = new Set(['top', 'bottom', 'outerwear'])
const MAX_BYTES = 5 * 1024 * 1024
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
}

function emptyToNull(v: FormDataEntryValue | null): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  return s ? s : null
}

export async function parseProductUrl(
  _prev: ParseState,
  formData: FormData,
): Promise<ParseState> {
  await requireUser()
  const url = String(formData.get('url') ?? '').trim()
  if (!url) return { error: 'Paste a product URL.' }

  try {
    const { html } = await fetchProductPage(url)
    return { product: extractProduct(html, url), sourceUrl: url }
  } catch (e) {
    const detail = e instanceof FetchError ? e.message : 'Could not read that page.'
    return {
      error: `${detail} Some retailers block automated requests - use the image-upload option below instead.`,
    }
  }
}

export async function saveWardrobeItem(
  _prev: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireUser()

  const category = String(formData.get('category') ?? '')
  if (!CATEGORIES.has(category)) return { error: 'Choose a category.' }

  let body: Blob
  let contentType: string
  const upload = formData.get('photo')
  const imageUrl = String(formData.get('imageUrl') ?? '').trim()

  if (upload instanceof File && upload.size > 0) {
    if (!EXT_BY_TYPE[upload.type]) {
      return { error: 'Use a JPEG, PNG, or WebP image.' }
    }
    if (upload.size > MAX_BYTES) return { error: 'Image must be 5 MB or smaller.' }
    body = upload
    contentType = upload.type
  } else if (imageUrl) {
    try {
      const img = await fetchImage(imageUrl)
      body = new Blob([img.data], { type: img.contentType })
      contentType = img.contentType
    } catch (e) {
      return {
        error: e instanceof FetchError ? e.message : 'Could not download that image.',
      }
    }
  } else {
    return { error: 'Pick or upload an image.' }
  }

  const supabase = await createClient()
  const ext = EXT_BY_TYPE[contentType] ?? 'jpg'
  const path = `${user.id}/item-${Date.now()}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from('item-images')
    .upload(path, body, { contentType, upsert: false })
  if (uploadError) return { error: 'Could not save the image. Please try again.' }

  const priceRaw = String(formData.get('price') ?? '').trim()
  const price = priceRaw ? Number(priceRaw) : null

  const { error: insertError } = await supabase.from('wardrobe_items').insert({
    user_id: user.id,
    category,
    image_path: path,
    source_url: emptyToNull(formData.get('sourceUrl')),
    store: emptyToNull(formData.get('store')),
    product_name: emptyToNull(formData.get('name')),
    price: price != null && !Number.isNaN(price) ? price : null,
    currency: emptyToNull(formData.get('currency')),
    colorway: emptyToNull(formData.get('colorway')),
    size: emptyToNull(formData.get('size')),
  })
  if (insertError) {
    await supabase.storage.from('item-images').remove([path])
    return { error: 'Could not save the item. Please try again.' }
  }

  revalidatePath('/dashboard')
  return { ok: true }
}
