import { version } from '@/package.json'

export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json(
    { version, build: process.env.NEXT_PUBLIC_BUILD_ID },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  )
}
