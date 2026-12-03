import type { UserRole } from "@/client"

/** Admin and Manager can see the Users and Metrics pages; everyone else cannot. */
export function canViewUsersAndMetrics(role: UserRole | undefined): boolean {
  return role === "admin" || role === "manager"
}

/** Only Admin can create, edit, or delete other users. */
export function canManageUsers(role: UserRole | undefined): boolean {
  return role === "admin"
}
