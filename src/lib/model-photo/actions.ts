'use server'

import { revalidatePath } from 'next/cache'

import { requireUser } from '@/lib/auth/dal'
import { createClient } from '@/lib/supabase/server'

const CONSENT_VERSION = '2026-06-03'
const MAX_BYTES = 10 * 1024 * 1024
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export type UploadState = { error?: string; ok?: boolean }

export async function uploadModelPhoto(
  _prev: UploadState,
  formData: FormData,
): Promise<UploadState> {
  const user = await requireUser()

  if (formData.get('consent') !== 'on') {
    return { error: 'Please confirm you have the rights to use this photo.' }
  }

  const file = formData.get('photo')
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Choose a photo to upload.' }
  }
  const ext = EXT_BY_TYPE[file.type]
  if (!ext) {
    return { error: 'Use a JPEG, PNG, or WebP image.' }
  }
  if (file.size > MAX_BYTES) {
    return { error: 'Photo must be 10 MB or smaller.' }
  }

  const supabase = await createClient()

  const { data: profile } = await supabase
    .from('profiles')
    .select('model_photo_path')
    .eq('id', user.id)
    .single()
  const previousPath: string | null = profile?.model_photo_path ?? null

  const path = `${user.id}/model-${Date.now()}.${ext}`
  const { error: uploadError } = await supabase.storage
    .from('model-photos')
    .upload(path, file, { contentType: file.type, upsert: false })
  if (uploadError) {
    return { error: 'Upload failed. Please try again.' }
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({
      model_photo_path: path,
      model_photo_consent_at: new Date().toISOString(),
      model_photo_consent_version: CONSENT_VERSION,
    })
    .eq('id', user.id)
  if (updateError) {
    // Avoid leaving an orphaned object if the profile update failed.
    await supabase.storage.from('model-photos').remove([path])
    return { error: 'Could not save your photo. Please try again.' }
  }

  if (previousPath && previousPath !== path) {
    await supabase.storage.from('model-photos').remove([previousPath])
  }

  revalidatePath('/dashboard')
  return { ok: true }
}
