'use client'

import { useActionState } from 'react'

import { renderOutfit } from '@/lib/tryon/actions'
import type { RenderState } from '@/lib/tryon/types'
import { Button } from '@/components/ui/button'

type Item = { id: string; name: string; category: string }

const initialState: RenderState = {}

const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs disabled:opacity-50'

const SLOTS = [
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
  { key: 'outerwear', label: 'Outerwear' },
] as const

export function OutfitBuilder({
  items,
  hasModelPhoto,
}: {
  items: Item[]
  hasModelPhoto: boolean
}) {
  const [state, action, pending] = useActionState(renderOutfit, initialState)

  if (!hasModelPhoto) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a model photo above to start trying things on.
      </p>
    )
  }
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add a wardrobe item to build a look.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <form action={action} className="flex flex-col gap-3 sm:w-72">
        {SLOTS.map(({ key, label }) => {
          const opts = items.filter((i) => i.category === key)
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {label}
              </span>
              <select
                name={key}
                defaultValue=""
                className={selectClass}
                disabled={opts.length === 0}
              >
                <option value="">— none —</option>
                {opts.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </div>
          )
        })}

        <Button type="submit" disabled={pending}>
          {pending ? 'Rendering…' : 'Render look'}
        </Button>
        {pending ? (
          <p className="text-xs text-muted-foreground">
            Layered looks take a few seconds per piece.
          </p>
        ) : null}
        {state.error ? (
          <p className="text-sm text-destructive">{state.error}</p>
        ) : null}
        {state.cached ? (
          <p className="text-xs text-muted-foreground">Instant — cached (free).</p>
        ) : null}
      </form>

      {state.imageUrl ? (
        <div className="flex-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state.imageUrl}
            alt="Outfit try-on"
            className="max-h-[28rem] rounded-md border object-contain"
          />
        </div>
      ) : null}
    </div>
  )
}
