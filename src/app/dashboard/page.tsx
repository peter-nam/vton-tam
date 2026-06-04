import { signOut } from '@/lib/auth/actions'
import { getProfile, getWardrobeItems, requireUser } from '@/lib/auth/dal'
import { createClient } from '@/lib/supabase/server'
import { AddItemFlow } from '@/components/add-item-flow'
import { ModelPhotoForm } from '@/components/model-photo-form'
import { OutfitBuilder } from '@/components/outfit-builder'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

export default async function DashboardPage() {
  const user = await requireUser()
  const [profile, items] = await Promise.all([getProfile(), getWardrobeItems()])

  const supabase = await createClient()

  let photoUrl: string | null = null
  if (profile?.model_photo_path) {
    const { data } = await supabase.storage
      .from('model-photos')
      .createSignedUrl(profile.model_photo_path, 60 * 60)
    photoUrl = data?.signedUrl ?? null
  }

  const itemUrls: Record<string, string> = {}
  if (items.length > 0) {
    const { data } = await supabase.storage
      .from('item-images')
      .createSignedUrls(
        items.map((i) => i.image_path),
        60 * 60,
      )
    data?.forEach((d) => {
      if (d.path && d.signedUrl) itemUrls[d.path] = d.signedUrl
    })
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-3xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Your wardrobe</h1>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </div>
        <form action={signOut}>
          <Button type="submit" variant="outline" size="sm">
            Sign out
          </Button>
        </form>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Your model photo</CardTitle>
          <CardDescription>
            {photoUrl
              ? 'This is the photo outfits get styled on. Upload a new one to replace it.'
              : 'Add the photo outfits will be styled on to get started.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 sm:flex-row sm:items-start">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt="Your model photo"
              className="h-64 w-48 shrink-0 rounded-md border object-cover"
            />
          ) : null}
          <div className="flex-1">
            <ModelPhotoForm hasPhoto={Boolean(photoUrl)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wardrobe</CardTitle>
          <CardDescription>
            Save garments by pasting a product link or uploading an image.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <AddItemFlow />

          {items.length > 0 ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="flex flex-col gap-1.5">
                  <div className="aspect-[3/4] overflow-hidden rounded-md border bg-muted">
                    {itemUrls[item.image_path] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={itemUrls[item.image_path]}
                        alt={item.product_name ?? 'Wardrobe item'}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <p className="truncate text-sm font-medium">
                    {item.product_name ?? 'Untitled item'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[item.store, item.category].filter(Boolean).join(' · ')}
                  </p>
                  {item.price != null ? (
                    <p className="text-xs text-muted-foreground">
                      {item.price} {item.currency ?? ''}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No items yet — add your first above.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Outfit builder</CardTitle>
          <CardDescription>
            Pick a top, bottom, and/or outerwear, then render the look on your
            model. Swapping a layer reuses the cached ones.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OutfitBuilder
            hasModelPhoto={Boolean(profile?.model_photo_path)}
            items={items.map((i) => ({
              id: i.id,
              name: i.product_name ?? 'Untitled item',
              category: i.category,
            }))}
          />
        </CardContent>
      </Card>
    </main>
  )
}
