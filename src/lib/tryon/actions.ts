'use server'

import { createHash } from 'node:crypto'

import { fal } from '@fal-ai/client'

import { requireUser } from '@/lib/auth/dal'
import { createClient } from '@/lib/supabase/server'
import type { RenderState } from '@/lib/tryon/types'

const DAILY_CAP = 20
const FASHN_MODEL = 'fal-ai/fashn/tryon/v1.6'
const SLOT_ORDER = ['bottom', 'top', 'outerwear'] as const
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

if (process.env.FAL_KEY) {
  fal.config({ credentials: process.env.FAL_KEY })
}

function itemSetHash(ids: string[]): string {
  return createHash('sha256').update(ids.join('\n')).digest('hex')
}

// Stable per-user seed keeps renders consistent across swaps.
function userSeed(userId: string): number {
  return parseInt(createHash('sha256').update(userId).digest('hex').slice(0, 7), 16)
}

function fashnCategory(category: string): 'tops' | 'bottoms' | 'auto' {
  if (category === 'bottom') return 'bottoms'
  if (category === 'top') return 'tops'
  return 'auto'
}

function falErrorMessage(e: unknown): string | null {
  const detail = (e as { body?: { detail?: Array<{ msg?: string }> } })?.body?.detail
  const msg = Array.isArray(detail) ? detail[0]?.msg : undefined
  if (msg && /pose|detect/i.test(msg)) {
    return 'Could not detect a full body. Use a clear, full-body model photo and a clean garment image.'
  }
  return null
}

type SupabaseServer = Awaited<ReturnType<typeof createClient>>

// Render one garment over a base image, store the result, return its path.
async function renderLayer(
  supabase: SupabaseServer,
  userId: string,
  baseBucket: string,
  basePath: string,
  garmentPath: string,
  category: string,
  seed: number,
  hash: string,
): Promise<string> {
  const [base, garment] = await Promise.all([
    supabase.storage.from(baseBucket).download(basePath),
    supabase.storage.from('item-images').download(garmentPath),
  ])
  if (!base.data || !garment.data) throw new Error('image download failed')

  // fal's servers can't reach our (possibly local) storage, so push the bytes.
  const [model_image, garment_image] = await Promise.all([
    fal.storage.upload(base.data),
    fal.storage.upload(garment.data),
  ])

  const result = await fal.subscribe(FASHN_MODEL, {
    input: { model_image, garment_image, category: fashnCategory(category), seed },
  })
  const out = result.data as { images?: Array<{ url?: string }> }
  const resultUrl = out?.images?.[0]?.url
  if (!resultUrl) throw new Error('no image returned')

  const res = await fetch(resultUrl)
  if (!res.ok) throw new Error('result fetch failed')
  const contentType = (res.headers.get('content-type') ?? 'image/png')
    .split(';')[0]
    .trim()
    .toLowerCase()
  const ext = EXT_BY_TYPE[contentType] ?? 'png'
  const data = await res.arrayBuffer()
  const path = `${userId}/render-${Date.now()}-${hash.slice(0, 8)}.${ext}`
  const { error: upErr } = await supabase.storage
    .from('renders')
    .upload(path, new Blob([data], { type: contentType }), {
      contentType,
      upsert: false,
    })
  if (upErr) throw new Error('render upload failed')
  return path
}

export async function renderOutfit(
  _prev: RenderState,
  formData: FormData,
): Promise<RenderState> {
  const user = await requireUser()

  // Layering order: bottom -> top -> outerwear (filled slots only).
  const orderedIds = SLOT_ORDER.map((slot) =>
    String(formData.get(slot) ?? '').trim(),
  ).filter(Boolean)
  if (orderedIds.length === 0) return { error: 'Pick at least one item.' }

  const supabase = await createClient()

  const { data: profile } = await supabase
    .from('profiles')
    .select('model_photo_path')
    .eq('id', user.id)
    .single()
  const modelPath: string | null = profile?.model_photo_path ?? null
  if (!modelPath) return { error: 'Add a model photo first.' }

  const { data: items } = await supabase
    .from('wardrobe_items')
    .select('id, image_path, category')
    .eq('user_id', user.id)
    .in('id', orderedIds)
  const byId = new Map((items ?? []).map((it) => [it.id as string, it]))
  if (orderedIds.some((id) => !byId.has(id))) {
    return { error: 'One of those items was not found.' }
  }

  const seed = userSeed(user.id)

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { count } = await supabase
    .from('renders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', since)
  let callsToday = count ?? 0

  // Build the look layer by layer, reusing any cached prefix (instant + free).
  let baseBucket = 'model-photos'
  let basePath = modelPath
  let callsMade = 0
  const prefix: string[] = []

  for (const id of orderedIds) {
    prefix.push(id)
    const hash = itemSetHash(prefix)

    const { data: existing } = await supabase
      .from('renders')
      .select('image_path')
      .eq('user_id', user.id)
      .eq('model_photo_path', modelPath)
      .eq('item_set_hash', hash)
      .eq('seed', seed)
      .maybeSingle()
    if (existing?.image_path) {
      baseBucket = 'renders'
      basePath = existing.image_path
      continue
    }

    if (!process.env.FAL_KEY) {
      return { error: 'Try-on isn’t configured yet (missing FAL_KEY).' }
    }
    if (callsToday >= DAILY_CAP) {
      return { error: `Daily try-on limit reached (${DAILY_CAP}). Try again later.` }
    }

    const item = byId.get(id)!
    let newPath: string
    try {
      newPath = await renderLayer(
        supabase,
        user.id,
        baseBucket,
        basePath,
        item.image_path,
        item.category,
        seed,
        hash,
      )
    } catch (e) {
      console.error('try-on: layer render failed', e)
      return { error: falErrorMessage(e) ?? 'Try-on failed. Please try again.' }
    }

    callsToday += 1
    callsMade += 1
    await supabase.from('renders').insert({
      user_id: user.id,
      model_photo_path: modelPath,
      item_set_hash: hash,
      seed,
      image_path: newPath,
    })
    baseBucket = 'renders'
    basePath = newPath
  }

  const { data: signed } = await supabase.storage
    .from('renders')
    .createSignedUrl(basePath, 60 * 60)
  return { imageUrl: signed?.signedUrl ?? null, cached: callsMade === 0 }
}
