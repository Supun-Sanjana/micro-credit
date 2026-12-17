'use client'

import Link from 'next/link'

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex items-center justify-center min-h-[60vh] font-sans px-5">
      <div className="text-center max-w-md">
        <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-5 text-xl">⚠️</div>
        <h2 className="text-xl font-semibold text-foreground mb-3">This page could not load</h2>
        <p className="text-muted-foreground mb-6 leading-relaxed text-sm">Try loading the page again. If it still fails, share the error reference with your administrator.</p>
        {error.digest && <p className="mb-4 text-sm text-muted-foreground">Error reference {error.digest}</p>}
        <div className="flex gap-3 justify-center">
          <button
            onClick={() => reset()}
            className="bg-navy-900 text-white px-5 py-2 rounded-xl font-medium text-sm hover:bg-navy-800 transition-colors"
          >
            Try Again
          </button>
          <Link
            href="/app/dashboard"
            className="border border-slate-200 text-slate-600 px-5 py-2 rounded-xl font-medium text-sm hover:bg-slate-50 transition-colors"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  )
}
