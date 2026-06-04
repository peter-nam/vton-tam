import 'server-only'

import { cache } from 'react'
import { redirect } from 'next/navigation'

import { createClient } from '@/lib/supabase/server'

export const getUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})

export const requireUser = cache(async () => {
  const user = await getUser()
  if (!user) redirect('/login')
  return user
})

export const getProfile = cache(async () => {
  const user = await getUser()
  if (!user) return null
  const supabase = await createClient()
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, model_photo_path, credits_balance')
    .eq('id', user.id)
    .single()
  return data
})

export const getWardrobeItems = cache(async () => {
  const user = await getUser()
  if (!user) return []
  const supabase = await createClient()
  const { data } = await supabase
    .from('wardrobe_items')
    .select(
      'id, category, image_path, store, product_name, price, currency, colorway, size, source_url',
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  return data ?? []
})
