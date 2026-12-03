import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { AxiosError } from "axios"
import { StrictMode } from "react"
import ReactDOM from "react-dom/client"
import { client } from "./client/client.gen"
import { ThemeProvider } from "./components/theme-provider"
import { Toaster } from "./components/ui/sonner"
import { clearSession } from "./hooks/useAuth"
import "./index.css"
import { routeTree } from "./routeTree.gen"

client.setConfig({
  baseURL: import.meta.env.VITE_API_URL ?? "",
  auth: () => localStorage.getItem("access_token") || "",
})

// The Authorization header actually sent on the failed request, read back
// from axios' own request config (works whether it was normalized into an
// AxiosHeaders instance or left as a plain object).
const getRequestBearerToken = (error: AxiosError): string | undefined => {
  const headers = error.config?.headers as
    | { get?: (name: string) => unknown; Authorization?: unknown }
    | undefined
  const raw =
    typeof headers?.get === "function"
      ? headers.get("Authorization")
      : headers?.Authorization
  return typeof raw === "string" ? raw : undefined
}

// A 401 can arrive after the user has already logged back in under a
// different account; only treat it as "this session is dead" if it was
// actually sent with the token that's current right now.
const isStaleSessionError = (error: AxiosError): boolean => {
  const currentToken = localStorage.getItem("access_token")
  if (!currentToken) {
    return true
  }
  return getRequestBearerToken(error) !== `Bearer ${currentToken}`
}

const handleApiError = (error: Error) => {
  if (!(error instanceof AxiosError)) {
    return
  }

  const status = error.response?.status

  if (status === 401) {
    if (isStaleSessionError(error)) {
      return
    }
    clearSession(queryClient)
    window.location.href = "/login"
    return
  }

  if (status === 403) {
    // Access was narrowed (role/is_active changed) but the token is still
    // valid: keep the session, refresh who the user is now, and let the
    // screen that made the call show its own error.
    queryClient.invalidateQueries({ queryKey: ["currentUser"] })
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: handleApiError,
  }),
  mutationCache: new MutationCache({
    onError: handleApiError,
  }),
})

const router = createRouter({ routeTree, context: { queryClient } })
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster richColors closeButton />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
