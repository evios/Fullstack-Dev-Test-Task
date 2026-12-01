import { redirect } from "@tanstack/react-router"

import {
  type Permission,
  type UserPublic,
  type UserRole,
  UsersService,
} from "@/client"

// Permissions are resolved by the backend (UserPublic.permissions); the UI only
// mirrors them. The backend enforces every rule regardless of what is shown here.
export const hasPermission = (
  user: UserPublic | null | undefined,
  permission: Permission,
) => user?.permissions.includes(permission) ?? false

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  manager: "Manager",
  member: "Member",
}

// Route guard for beforeLoad: always asks the backend for the current user so
// direct navigation reflects the latest role, not a cached one.
export const requirePermission = (permission: Permission) => async () => {
  const { data: user } = await UsersService.readUserMe()
  if (!hasPermission(user, permission)) {
    throw redirect({ to: "/" })
  }
}
