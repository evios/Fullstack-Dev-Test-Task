import { useQuery } from "@tanstack/react-query"
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { AxiosError } from "axios"
import { useEffect } from "react"

import { type UserPublic, UsersService } from "@/client"
import AddUser from "@/components/Admin/AddUser"
import {
  adminColumns,
  baseColumns,
  type UserTableData,
} from "@/components/Admin/columns"
import { DataTable } from "@/components/Common/DataTable"
import PendingUsers from "@/components/Pending/PendingUsers"
import useAuth from "@/hooks/useAuth"
import { canManageUsers, canViewUsersAndMetrics } from "@/lib/access"

function getUsersQueryOptions() {
  return {
    queryFn: async () =>
      (await UsersService.readUsers({ query: { skip: 0, limit: 100 } })).data,
    queryKey: ["users"],
    // A denied request won't succeed by retrying it unchanged; retrying
    // would only delay isError from flipping, leaving stale data on
    // screen for several seconds after access was actually revoked.
    retry: false,
  }
}

export const Route = createFileRoute("/_layout/admin")({
  component: Admin,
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
        title: "Admin - FastAPI Template",
      },
    ],
  }),
})

function UsersTable({ canManage }: { canManage: boolean }) {
  const { user: currentUser } = useAuth()
  const {
    data: users,
    isPending,
    isError,
    error,
  } = useQuery(getUsersQueryOptions())

  if (isPending) {
    return <PendingUsers />
  }

  if (isError) {
    const status = error instanceof AxiosError ? error.response?.status : undefined

    // A 401/403 here means access was narrowed after this query started
    // (e.g. a demotion mid-flight, possibly before the currentUser
    // refetch it triggered has even landed). Using useQuery instead of
    // useSuspenseQuery keeps that error local instead of throwing to an
    // error boundary; hide the table and let the existing session
    // mechanism (main.tsx) and the parent's own role re-check perform the
    // redirect once currentUser catches up. Anything else is a real
    // failure worth surfacing.
    if (status === 401 || status === 403) {
      return null
    }
    return <p className="text-destructive">Could not load users</p>
  }

  const tableData: UserTableData[] = users.data.map((user: UserPublic) => ({
    ...user,
    isCurrentUser: currentUser?.id === user.id,
  }))

  return (
    <DataTable
      columns={canManage ? adminColumns : baseColumns}
      data={tableData}
    />
  )
}

function Admin() {
  const { user: currentUser } = useAuth()
  const navigate = useNavigate()
  const allowed = canViewUsersAndMetrics(currentUser?.role)

  // beforeLoad only covers a fresh navigation. For a tab that's already
  // open, currentUser can change later (role revoked, see 403 handling in
  // main.tsx) and this re-check is what actually reacts to that: it must
  // run, and the table must stop rendering, before UsersTable (which
  // queries the user list) ever mounts.
  useEffect(() => {
    if (currentUser && !allowed) {
      navigate({ to: "/", search: { accessDenied: true }, replace: true })
    }
  }, [currentUser, allowed, navigate])

  if (!currentUser || !allowed) {
    return null
  }

  const canManage = canManageUsers(currentUser.role)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Users</h1>
          <p className="text-muted-foreground">
            Manage user accounts and permissions
          </p>
        </div>
        {canManage && <AddUser />}
      </div>
      <UsersTable canManage={canManage} />
    </div>
  )
}
