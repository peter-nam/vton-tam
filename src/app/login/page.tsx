import { signInWithGoogle, signInWithMagicLink } from '@/lib/auth/actions'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>
}) {
  const { sent, error } = await searchParams

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Sign in to trainamodel.ai</CardTitle>
          <CardDescription>Be the model. Style anything on yourself.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {sent ? (
            <p className="text-sm text-muted-foreground">
              Check{' '}
              <span className="font-medium text-foreground">{sent}</span> for a
              magic link to finish signing in.
            </p>
          ) : (
            <form action={signInWithMagicLink} className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
              <Button type="submit" className="w-full">
                Send magic link
              </Button>
            </form>
          )}

          <div className="relative text-center text-xs text-muted-foreground">
            <div className="absolute inset-0 top-1/2 -z-0 border-t" />
            <span className="bg-card relative px-2">or</span>
          </div>

          <form action={signInWithGoogle}>
            <Button type="submit" variant="outline" className="w-full">
              Continue with Google
            </Button>
          </form>

          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : null}
        </CardContent>
      </Card>
    </main>
  )
}
