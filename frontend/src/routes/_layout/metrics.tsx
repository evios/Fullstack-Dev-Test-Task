import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"

import { MetricsService, type UserRole } from "@/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ROLE_LABELS, requirePermission } from "@/lib/permissions"

export const Route = createFileRoute("/_layout/metrics")({
  component: Metrics,
  beforeLoad: requirePermission("metrics:read"),
  head: () => ({
    meta: [
      {
        title: "Metrics - FastAPI Template",
      },
    ],
  }),
})

function MetricCard({ title, value }: { title: string; value?: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-3xl font-bold">{value ?? "–"}</CardContent>
    </Card>
  )
}

function Metrics() {
  const { data: metrics } = useQuery({
    queryKey: ["metrics"],
    queryFn: async () => (await MetricsService.readMetrics()).data,
  })

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Metrics</h1>
        <p className="text-muted-foreground">Basic usage overview</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard title="Total users" value={metrics?.total_users} />
        <MetricCard title="Active users" value={metrics?.active_users} />
        <MetricCard title="Total items" value={metrics?.total_items} />
        {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
          <MetricCard
            key={role}
            title={`${ROLE_LABELS[role]}s`}
            value={metrics?.users_by_role[role]}
          />
        ))}
      </div>
    </div>
  )
}
