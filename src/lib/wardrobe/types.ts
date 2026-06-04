export type ParsedCategory = 'top' | 'bottom' | 'outerwear'

export type ParsedProduct = {
  images: string[]
  name: string | null
  price: number | null
  currency: string | null
  store: string | null
  colorway: string | null
  category: ParsedCategory
}

export type ParseState = {
  error?: string
  product?: ParsedProduct
  sourceUrl?: string
}

export type SaveState = { error?: string; ok?: boolean }
