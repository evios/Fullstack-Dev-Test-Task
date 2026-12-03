import { useQuery } from "@tanstack/react-query"
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { AxiosError } from "axios"
import { useEffect } from "react"

import { MetricsService } from "@/client"
import useAuth from "@/hooks/useAuth"
import { canViewUsersAndMetrics } from "@/lib/access"

export const Route = createFileRoute("/_layout/metrics")({
  component: Metrics,
  // The parent `_layout` guard already fetched the current user for this
  // navigation; reuse it instead of calling the SDK a second time. It's
  // absent only when that check turned out to be stale, in which case this
  // navigation is itself being superseded, and routing away is harmless.
  beforeLoad: async ({ context }) => {
    if (!("user" in context) || !canViewUsersAndMetrics(context.user.role)) {
      throw redirect({
        to: "/",
        search: { accessDenied: true },
        replace: true,
      })
    }
  },
  head: () => ({
    meta: [
      {
        title: "Metrics - FastAPI Template",
      },
    ],
  }),
})

function MetricsContent() {
  const { data, isPending, isError, error } = useQuery({
    queryKey: ["metrics"],
    queryFn: async () => (await MetricsService.readMetrics()).data,
    // A denied or failed request won't succeed by retrying it unchanged;
    // retrying would only delay isError from flipping, leaving the stub
    // stuck on "Loading…" for several seconds past the real outcome.
    retry: false,
  })

  if (isPending) {
    return <p className="text-muted-foreground">Loading metrics…</p>
  }

  if (isError) {
    const status = error instanceof AxiosError ? error.response?.status : undefined

    // A 401/403 here means the session itself changed (token died, or
    // access was narrowed) after this query started; the existing session
    // mechanism (main.tsx) reacts to both — ending the session or
    // refreshing currentUser — and this screen's own role re-check takes
    // it from there. Anything else is a real failure worth surfacing.
    if (status === 401 || status === 403) {
      return null
    }
    return <p className="text-destructive">Could not load metrics</p>
  }

  return <p className="text-muted-foreground">{data.message}</p>
}

function Metrics() {
  const { user: currentUser } = useAuth()
  const navigate = useNavigate()
  const allowed = canViewUsersAndMetrics(currentUser?.role)

  // beforeLoad only covers a fresh navigation. For a tab that's already
  // open, currentUser can change later (role revoked, see 403 handling in
  // main.tsx) and this re-check is what actually reacts to that: it must
  // run, and the query must stop mounting, before MetricsContent ever
  // fires its request.
  useEffect(() => {
    if (currentUser && !allowed) {
      navigate({ to: "/", search: { accessDenied: true }, replace: true })
    }
  }, [currentUser, allowed, navigate])

  if (!currentUser || !allowed) {
    return null
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Metrics</h1>
      </div>
      <MetricsContent />
    </div>
  )
}
