// Note: the `PrivateService` is only available when generating the client
// for local environments
import {
  LoginService,
  PrivateService,
  type UserRole,
  UsersService,
} from "../../src/client"
import { client } from "../../src/client/client.gen"
import { firstSuperuser, firstSuperuserPassword } from "../config"

client.setConfig({
  baseURL: `${process.env.VITE_API_URL}`,
})

export const createUser = async ({
  email,
  password,
}: {
  email: string
  password: string
}) => {
  const response = await PrivateService.createUser({
    body: {
      email,
      password,
      is_verified: true,
      full_name: "Test User",
    },
  })
  return response.data
}

// The unauthenticated /private endpoint always creates a Member; Admin and
// Manager can only come from the real admin-create/update routes, so log in
// as the seeded Admin and use those.
const asAdmin = async () => {
  const loginResponse = await LoginService.loginAccessToken({
    body: { username: firstSuperuser, password: firstSuperuserPassword },
  })
  return {
    Authorization: `Bearer ${loginResponse.data.access_token}`,
  }
}

export const createUserWithRole = async ({
  email,
  password,
  role,
  fullName,
}: {
  email: string
  password: string
  role: UserRole
  fullName?: string
}) => {
  const response = await UsersService.createUser({
    body: {
      email,
      password,
      full_name: fullName,
      role,
    },
    headers: await asAdmin(),
  })
  return response.data
}

export const createManagerUser = (args: {
  email: string
  password: string
  fullName?: string
}) => createUserWithRole({ ...args, role: "manager" })

export const createAdminUser = (args: {
  email: string
  password: string
  fullName?: string
}) => createUserWithRole({ ...args, role: "admin" })

// Used to simulate another Admin changing someone's role while that
// someone's own tab is still open.
export const updateUserRole = async ({
  userId,
  role,
}: {
  userId: string
  role: UserRole
}) => {
  const response = await UsersService.updateUser({
    path: { user_id: userId },
    body: { role },
    headers: await asAdmin(),
  })
  return response.data
}
