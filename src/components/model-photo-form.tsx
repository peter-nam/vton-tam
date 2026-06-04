'use client'

import { useActionState } from 'react'

import { uploadModelPhoto, type UploadState } from '@/lib/model-photo/actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const initialState: UploadState = {}

export function ModelPhotoForm({ hasPhoto }: { hasPhoto: boolean }) {
  const [state, action, pending] = useActionState(uploadModelPhoto, initialState)

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="photo">
          {hasPhoto ? 'Replace your photo' : 'Upload your photo'}
        </Label>
        <Input
          id="photo"
          name="photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          required
        />
        <p className="text-xs text-muted-foreground">
          Use a clear, well-lit, full-body shot facing the camera, ideally
          against a plain background. JPEG, PNG, or WebP, up to 10&nbsp;MB.
        </p>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" className="mt-1" required />
        <span>
          I confirm this photo is of me (or someone who has given me
          permission), and that I have the rights to use it.
        </span>
      </label>

      {state.error ? (
        <p className="text-sm text-destructive">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? 'Uploading…' : hasPhoto ? 'Replace photo' : 'Upload photo'}
      </Button>
    </form>
  )
}
