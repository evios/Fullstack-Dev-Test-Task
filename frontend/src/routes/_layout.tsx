import { createFileRoute, Outlet, redirect } from "@tanstack/react-router"
import { AxiosError } from "axios"

import { UsersService } from "@/client"
import { Footer } from "@/components/Common/Footer"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { clearSession, isLoggedIn } from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: async ({ context, abortController }) => {
    if (!isLoggedIn()) {
      throw redirect({ to: "/login", replace: true })
    }

    // The token this check belongs to. If it no longer matches when the
    // request settles, the user logged out and back in (possibly as
    // someone else) while it was in flight, and this response is stale.
    const tokenAtRequestTime = localStorage.getItem("access_token")
    const isSameSession = () =>
      localStorage.getItem("access_token") === tokenAtRequestTime

    // Called directly against the SDK (not through React Query), so its
    // 401 is handled right here rather than by the global query/mutation
    // error handler in main.tsx. The abort signal lets the router cancel
    // the call outright once this navigation is superseded.
    try {
      const { data: user } = await UsersService.readUserMe({
        signal: abortController.signal,
      })
      if (!isSameSession()) {
        // Don't clobber a newer session's cache with a stale user.
        return
      }
      context.queryClient.setQueryData(["currentUser"], user)
      return { user }
    } catch (error) {
      if (!isSameSession()) {
        // Likewise, a stale failure must not tear down a session that
        // isn't the one that produced it.
        return
      }
      if (error instanceof AxiosError && error.response?.status === 401) {
        clearSession(context.queryClient)
        throw redirect({ to: "/login", replace: true })
      }
      // Network errors and 5xx are not a session problem: let the route's
      // error boundary handle them.
      throw error
    }
  },
})

function Layout() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
        </header>
        <main className="flex-1 p-6 md:p-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
        <Footer />
      </SidebarInset>
    </SidebarProvider>
  )
}
