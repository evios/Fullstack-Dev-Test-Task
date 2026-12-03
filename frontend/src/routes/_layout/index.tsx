import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

import { Alert, AlertTitle } from "@/components/ui/alert"
import useAuth from "@/hooks/useAuth"

const searchSchema = z.object({
  accessDenied: z.boolean().optional(),
})

export const Route = createFileRoute("/_layout/")({
  component: Dashboard,
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      {
        title: "Dashboard - FastAPI Template",
      },
    ],
  }),
})

function Dashboard() {
  const { user: currentUser } = useAuth()
  const { accessDenied } = Route.useSearch()

  return (
    <div className="flex flex-col gap-6">
      {accessDenied && (
        <Alert variant="destructive">
          <AlertTitle>You don't have access to this page</AlertTitle>
        </Alert>
      )}
      <div>
        <h1 className="text-2xl truncate max-w-sm">
          Hi, {currentUser?.full_name || currentUser?.email} 👋
        </h1>
        <p className="text-muted-foreground">
          Welcome back, nice to see you again!!!
        </p>
      </div>
    </div>
  )
}
