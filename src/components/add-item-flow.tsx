'use client'

import { useActionState, useEffect, useState, type ReactNode } from 'react'

import { parseProductUrl, saveWardrobeItem } from '@/lib/wardrobe/actions'
import type { ParsedProduct } from '@/lib/wardrobe/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const EMPTY_PRODUCT: ParsedProduct = {
  images: [],
  name: null,
  price: null,
  currency: null,
  store: null,
  colorway: null,
  category: 'top',
}

const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs'

export function AddItemFlow() {
  const [parseState, parseAction, parsing] = useActionState(parseProductUrl, {})
  const [saveState, saveAction, saving] = useActionState(saveWardrobeItem, {})

  const [product, setProduct] = useState<ParsedProduct | null>(null)
  const [sourceUrl, setSourceUrl] = useState('')
  const [selectedImage, setSelectedImage] = useState('')
  const [uploadMode, setUploadMode] = useState(false)

  useEffect(() => {
    if (parseState.product) {
      setProduct(parseState.product)
      setSourceUrl(parseState.sourceUrl ?? '')
      setSelectedImage(parseState.product.images[0] ?? '')
      setUploadMode(parseState.product.images.length === 0)
    }
  }, [parseState])

  useEffect(() => {
    if (saveState.ok) {
      setProduct(null)
      setSourceUrl('')
      setSelectedImage('')
      setUploadMode(false)
    }
  }, [saveState.ok])

  if (!product) {
    return (
      <div className="flex flex-col gap-3">
        <form action={parseAction} className="flex flex-col gap-2 sm:flex-row">
          <Input name="url" type="url" placeholder="Paste a product URL" required />
          <Button type="submit" disabled={parsing} className="shrink-0">
            {parsing ? 'Reading…' : 'Fetch details'}
          </Button>
        </form>
        {parseState.error ? (
          <p className="text-sm text-destructive">{parseState.error}</p>
        ) : null}
        <button
          type="button"
          className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline"
          onClick={() => {
            setProduct(EMPTY_PRODUCT)
            setUploadMode(true)
          }}
        >
          or upload an image instead
        </button>
      </div>
    )
  }

  const showPicker = !uploadMode && product.images.length > 0

  return (
    <form action={saveAction} className="flex flex-col gap-4">
      {showPicker ? (
        <div className="flex flex-col gap-2">
          <Label>Pick the garment image</Label>
          <div className="flex flex-wrap gap-2">
            {product.images.map((img) => (
              <button
                key={img}
                type="button"
                onClick={() => setSelectedImage(img)}
                className={`rounded-md border p-1 ${
                  selectedImage === img ? 'ring-2 ring-ring' : 'opacity-80'
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-28 w-20 rounded object-cover" />
              </button>
            ))}
          </div>
          <input type="hidden" name="imageUrl" value={selectedImage} />
          <button
            type="button"
            className="w-fit text-xs text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => setUploadMode(true)}
          >
            none of these — upload my own
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor="photo">Garment image</Label>
          <Input
            id="photo"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Category">
          <select name="category" defaultValue={product.category} className={selectClass}>
            <option value="top">Top</option>
            <option value="bottom">Bottom</option>
            <option value="outerwear">Outerwear</option>
          </select>
        </Field>
        <Field label="Name">
          <Input name="name" defaultValue={product.name ?? ''} />
        </Field>
        <Field label="Store">
          <Input name="store" defaultValue={product.store ?? ''} />
        </Field>
        <Field label="Colorway">
          <Input name="colorway" defaultValue={product.colorway ?? ''} />
        </Field>
        <Field label="Price">
          <Input name="price" defaultValue={product.price ?? ''} inputMode="decimal" />
        </Field>
        <Field label="Currency">
          <Input name="currency" defaultValue={product.currency ?? ''} placeholder="USD" />
        </Field>
        <Field label="Size">
          <Input name="size" defaultValue="" placeholder="e.g. M" />
        </Field>
      </div>

      <input type="hidden" name="sourceUrl" value={sourceUrl} />

      {saveState.error ? (
        <p className="text-sm text-destructive">{saveState.error}</p>
      ) : null}

      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Add to wardrobe'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setProduct(null)}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}
