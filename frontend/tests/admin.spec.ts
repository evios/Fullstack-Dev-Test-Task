import { expect, type Page, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config.ts"
import {
  createAdminUser,
  createManagerUser,
  createUser,
  updateUserRole,
} from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

// TanStack Query's focusManager listens for "visibilitychange" on
// `window` (not `document`, and not "focus") and refetches
// window-focus-enabled queries, currentUser among them; dispatching it
// directly stands in for the tab actually regaining focus in a real
// browser.
const refetchCurrentUser = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")))

const selectRole = async (page: Page, role: "Admin" | "Manager" | "Member") => {
  await page.getByLabel("Role").click()
  await page.getByRole("option", { name: role, exact: true }).click()
}

// The table paginates client-side (10 rows/page) over everyone in the
// system, sorted newest-first. These tests share one real backend with
// every other parallel worker, which keeps creating users throughout the
// run, so a row that was on page 1 a moment ago can have been pushed to
// page 2+ by the time a later assertion runs. Page forward until it shows
// up instead of assuming it's still on the page we started on.
//
// Each page gets a short grace period rather than an instant check: right
// after a mutation, the table can still be re-rendering with the refetched
// data, and a zero-wait "is it here" that answers too early would wrongly
// page forward and never come back to the page the row is actually on.
const findUserRow = async (page: Page, email: string) => {
  const row = page.getByRole("row").filter({ hasText: email })
  for (let attempt = 0; attempt < 20; attempt++) {
    const foundOnThisPage = await row
      .first()
      .waitFor({ state: "visible", timeout: 500 })
      .then(() => true)
      .catch(() => false)
    if (foundOnThisPage) {
      return row
    }
    const nextPage = page.getByRole("button", { name: "Go to next page" })
    if (!(await nextPage.isEnabled().catch(() => false))) {
      break
    }
    await nextPage.click()
  }
  return row
}

test("Admin page is accessible and shows correct title", async ({ page }) => {
  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
  await expect(
    page.getByText("Manage user accounts and permissions"),
  ).toBeVisible()
})

test("Add User button is visible", async ({ page }) => {
  await page.goto("/admin")
  await expect(page.getByRole("button", { name: "Add User" })).toBeVisible()
})

test.describe("Admin user management", () => {
  test("Create a new user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()
    const fullName = "Test User Admin"

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Full name").fill(fullName)
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByPlaceholder("Password").last().fill(password)

    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow).toBeVisible()
    await expect(userRow.getByText("member", { exact: true })).toBeVisible()
  })

  test("Create an Admin", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByPlaceholder("Password").last().fill(password)
    await selectRole(page, "Admin")
    await page.getByLabel("Is active?").check()

    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow.getByText("admin", { exact: true })).toBeVisible()
  })

  test("Create a Manager", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByPlaceholder("Password").last().fill(password)
    await selectRole(page, "Manager")
    await page.getByLabel("Is active?").check()

    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow.getByText("manager", { exact: true })).toBeVisible()
  })

  test("Edit a user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()
    const originalName = "Original Name"
    const updatedName = "Updated Name"

    await page.getByRole("button", { name: "Add User" }).click()
    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Full name").fill(originalName)
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByPlaceholder("Password").last().fill(password)
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()
    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await userRow.getByRole("button", { name: "User actions" }).click()

    await page.getByRole("menuitem", { name: "Edit User" }).click()

    await page.getByPlaceholder("Full name").fill(updatedName)
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User updated successfully")).toBeVisible()
    await expect(page.getByText(updatedName)).toBeVisible()
  })

  test("Editing a Manager's name does not change their role", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    const updatedName = "Renamed Manager"

    await createManagerUser({
      email,
      password,
      fullName: "Original Manager",
    })

    await page.goto("/admin")

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow.getByText("manager", { exact: true })).toBeVisible()

    await userRow.getByRole("button", { name: "User actions" }).click()
    await page.getByRole("menuitem", { name: "Edit User" }).click()

    // Only the name is touched; the Role select is left alone.
    await page.getByPlaceholder("Full name").fill(updatedName)
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User updated successfully")).toBeVisible()

    const updatedRow = await findUserRow(page, email)
    await expect(updatedRow.getByText(updatedName)).toBeVisible()
    await expect(updatedRow.getByText("manager", { exact: true })).toBeVisible()
  })

  test("Deliberately changing role and active status in Edit User persists both changes", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    await createUser({ email, password })

    await page.goto("/admin")

    const userRow = page.getByRole("row").filter({ hasText: email })
    await expect(userRow.getByText("member", { exact: true })).toBeVisible()
    await expect(userRow.getByText("Active", { exact: true })).toBeVisible()

    await userRow.getByRole("button", { name: "User actions" }).click()
    await page.getByRole("menuitem", { name: "Edit User" }).click()

    // The opposite of the previous test: both fields are deliberately
    // touched, so both changes must actually be saved.
    await selectRole(page, "Admin")
    await page.getByLabel("Is active?").uncheck()
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User updated successfully")).toBeVisible()

    const updatedRow = await findUserRow(page, email)
    await expect(updatedRow.getByText("admin", { exact: true })).toBeVisible()
    await expect(
      updatedRow.getByText("Inactive", { exact: true }),
    ).toBeVisible()
  })

  test("Delete a user successfully", async ({ page }) => {
    await page.goto("/admin")

    const email = randomEmail()
    const password = randomPassword()

    await page.getByRole("button", { name: "Add User" }).click()
    await page.getByPlaceholder("Email").fill(email)
    await page.getByPlaceholder("Password").first().fill(password)
    await page.getByPlaceholder("Password").last().fill(password)
    await page.getByRole("button", { name: "Save" }).click()

    await expect(page.getByText("User created successfully")).toBeVisible()

    await expect(page.getByRole("dialog")).not.toBeVisible()

    const userRow = page.getByRole("row").filter({ hasText: email })
    await userRow.getByRole("button", { name: "User actions" }).click()

    await page.getByRole("menuitem", { name: "Delete User" }).click()

    await page.getByRole("button", { name: "Delete" }).click()

    await expect(
      page.getByText("The user was deleted successfully"),
    ).toBeVisible()

    await expect(
      page.getByRole("row").filter({ hasText: email }),
    ).not.toBeVisible()
  })

  test("Cancel user creation", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()
    await page.getByPlaceholder("Email").fill("test@example.com")

    await page.getByRole("button", { name: "Cancel" }).click()

    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("Email is required and must be valid", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill("invalid-email")
    await page.getByPlaceholder("Email").blur()

    await expect(page.getByText("Invalid email address")).toBeVisible()
  })

  test("Password must be at least 8 characters", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(randomEmail())
    await page.getByPlaceholder("Password").first().fill("short")
    await page.getByPlaceholder("Password").last().fill("short")
    await page.getByRole("button", { name: "Save" }).click()

    await expect(
      page.getByText("Password must be at least 8 characters"),
    ).toBeVisible()
  })

  test("Passwords must match", async ({ page }) => {
    await page.goto("/admin")

    await page.getByRole("button", { name: "Add User" }).click()

    await page.getByPlaceholder("Email").fill(randomEmail())
    await page.getByPlaceholder("Password").first().fill(randomPassword())
    await page.getByPlaceholder("Password").last().fill("different12345")
    await page.getByPlaceholder("Password").last().blur()

    await expect(page.getByText("The passwords don't match")).toBeVisible()
  })
})

test.describe("Admin page access control", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("Member is redirected home and keeps their session", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createUser({ email, password })
    await logInUser(page, email, password)

    await page.goto("/admin")

    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()
    await expect(page.getByRole("heading", { name: "Users" })).not.toBeVisible()

    // The redirect is an access decision, not a session failure: the
    // Member is still logged in and can reach a page they do own.
    await page.goto("/settings")
    await expect(page).toHaveURL("/settings")
    await expect(page.getByRole("tab", { name: "My profile" })).toBeVisible()
  })

  test("Manager sees the users table but no management controls", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createManagerUser({ email, password })
    await logInUser(page, email, password)

    await expect(page.getByRole("link", { name: "Users" })).toBeVisible()

    await page.goto("/admin")

    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()

    // Wait for an actual data row — not just the heading or a skeleton —
    // before asserting the management controls are absent, so this can't
    // pass for the wrong reason (the table hasn't finished loading yet).
    // Wait on this Manager's own row, not the seed Admin: the API returns
    // only the newest 100 users, and the long-lived seed Admin can fall
    // out of that window after enough parallel runs, while a row created
    // moments ago is guaranteed to be in it. findUserRow always returns a
    // Locator, even when the row was never found, so the wait must be
    // followed by a real assertion on it.
    await expect(await findUserRow(page, email)).toBeVisible()

    await expect(
      page.getByRole("button", { name: "Add User" }),
    ).not.toBeVisible()
    await expect(
      page.getByRole("button", { name: "User actions" }),
    ).toHaveCount(0)
  })

  test("Superuser can access admin page", async ({ page }) => {
    await logInUser(page, firstSuperuser, firstSuperuserPassword)

    await page.goto("/admin")

    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
  })
})

test.describe("Role change in an already open tab", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("Admin demoted to Manager keeps the table but loses management controls", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    const admin = await createAdminUser({ email, password })

    await logInUser(page, email, password)
    await page.goto("/admin")
    await expect(page.getByRole("button", { name: "Add User" })).toBeVisible()

    // Wait for this Admin's own row — freshly created, so guaranteed to be
    // within the API's most-recent-100 window, unlike the long-lived seed
    // Admin — before demoting, so the post-demotion check below can prove
    // the table kept showing real data instead of just the heading.
    await expect(await findUserRow(page, email)).toBeVisible()

    // A different Admin (the seeded superuser) demotes this tab's user
    // without it navigating anywhere.
    await updateUserRole({ userId: admin.id, role: "manager" })
    await refetchCurrentUser(page)

    await expect(
      page.getByRole("button", { name: "Add User" }),
    ).not.toBeVisible()
    await expect(
      page.getByRole("button", { name: "User actions" }),
    ).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
    await expect(await findUserRow(page, email)).toBeVisible()
    await expect(page).toHaveURL(/\/admin/)
  })

  test("Manager demoted to Member loses the table and is sent home", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    const manager = await createManagerUser({ email, password })

    await logInUser(page, email, password)
    await page.goto("/admin")
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()

    // Wait for a row to actually be showing before the demotion, so losing
    // the table afterward proves the already-displayed data was removed —
    // not just that it never appeared in the first place. Wait on this
    // Manager's own row, not the seed Admin: the API returns only the
    // newest 100 users, and the long-lived seed Admin can fall out of that
    // window after enough parallel runs. findUserRow always returns a
    // Locator, even when the row was never found, so the wait must be
    // followed by a real assertion on it.
    await expect(await findUserRow(page, email)).toBeVisible()

    await updateUserRole({ userId: manager.id, role: "member" })
    await refetchCurrentUser(page)

    await page.waitForURL("/?accessDenied=true")
    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()
  })

  test("First Users list request getting a 403 with an empty cache does not crash the page", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    const manager = await createManagerUser({ email, password })

    await logInUser(page, email, password)

    // Intercepts are installed before navigation, so both the layout
    // guard's /users/me and the table's very first /users/ request (empty
    // cache — exactly what used to throw to an error boundary via
    // useSuspenseQuery) go through this tab's own route handlers.
    let meCallCount = 0
    let releaseSecondMe = () => {}
    const secondMeDelayed = new Promise<void>((resolve) => {
      releaseSecondMe = resolve
    })
    await page.route(
      (url) => url.pathname === "/api/v1/users/me",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue()
          return
        }
        meCallCount += 1
        // The first call is the _layout guard's own fetch, made before the
        // demotion below even happens: let it through as-is, still seeing
        // the Manager role.
        if (meCallCount > 1) {
          await secondMeDelayed
        }
        await route.continue()
      },
    )

    let listCallCount = 0
    let releaseFirstList = () => {}
    const firstListDelayed = new Promise<void>((resolve) => {
      releaseFirstList = resolve
    })
    await page.route(
      (url) => url.pathname === "/api/v1/users/",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.continue()
          return
        }
        listCallCount += 1
        if (listCallCount === 1) {
          await firstListDelayed
        }
        await route.continue()
      },
    )

    await page.goto("/admin")

    // goto only waits for the document to load; /users/me can still be
    // in flight. Wait for the first list request to actually be sitting
    // on the intercept before demoting, so the route guard has already
    // let the Manager through and the demotion can't win the race by
    // landing before the list request even starts.
    await expect.poll(() => listCallCount).toBe(1)

    // Demote on the backend while the table's first list request is still
    // held, then let it through: it now reaches FastAPI with the role
    // already changed, and gets a genuine 403 — not a simulated one.
    await updateUserRole({ userId: manager.id, role: "member" })

    const listForbidden = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/users/" &&
        response.request().method() === "GET" &&
        response.status() === 403,
    )
    releaseFirstList()
    await listForbidden

    // That 403 is what triggers main.tsx's global handler to invalidate
    // currentUser — no visibilitychange needed. The resulting second
    // /users/me is held, so the page must still be on /admin, with
    // nothing crashed, while currentUser is stale.
    await expect(page.getByRole("row")).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Users" })).toBeVisible()
    await expect(page).toHaveURL(/\/admin/)

    const accessTokenBeforeRedirect = await page.evaluate(() =>
      localStorage.getItem("access_token"),
    )

    // Once /users/me is allowed to resolve with the real, now-demoted
    // role, the stale-role redirect fires.
    releaseSecondMe()
    await page.waitForURL("/?accessDenied=true")
    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()

    // This was a 403, not a session failure: the same token survives.
    const accessTokenAfterRedirect = await page.evaluate(() =>
      localStorage.getItem("access_token"),
    )
    expect(accessTokenAfterRedirect).toBe(accessTokenBeforeRedirect)
    expect(accessTokenAfterRedirect).not.toBeNull()
  })
})
