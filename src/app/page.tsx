import Link from 'next/link'
import { redirect } from 'next/navigation'

import { getUser } from '@/lib/auth/dal'
import { Button } from '@/components/ui/button'

export default async function Home() {
  const user = await getUser()
  if (user) redirect('/dashboard')

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">trainamodel.ai</h1>
        <p className="text-muted-foreground">
          Be the model. Style anything on yourself.
        </p>
      </div>
      <Button asChild>
        <Link href="/login">Get started</Link>
      </Button>
    </main>
  )
}
