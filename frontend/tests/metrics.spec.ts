import { expect, type Page, test } from "@playwright/test"
import { createManagerUser, createUser, updateUserRole } from "./utils/privateApi"
import { randomEmail, randomPassword } from "./utils/random"
import { logInUser } from "./utils/user"

// TanStack Query's focusManager listens for "visibilitychange" on
// `window` (not `document`, and not "focus") and refetches
// window-focus-enabled queries, currentUser among them; dispatching it
// directly stands in for the tab actually regaining focus in a real
// browser.
const refetchCurrentUser = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")))

test("Admin sees the Metrics link and the stub response", async ({ page }) => {
  await page.goto("/metrics")

  await expect(page.getByRole("heading", { name: "Metrics" })).toBeVisible()
  // Asserting on the response text (not just the heading) confirms the
  // page actually loaded data from the backend, not just rendered a shell.
  await expect(
    page.getByText("Metrics are not configured yet"),
  ).toBeVisible()
})

test.describe("Metrics page access control", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("Manager sees the Metrics link and the stub response", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createManagerUser({ email, password })
    await logInUser(page, email, password)

    await expect(page.getByRole("link", { name: "Metrics" })).toBeVisible()

    await page.goto("/metrics")

    await expect(page.getByRole("heading", { name: "Metrics" })).toBeVisible()
    await expect(
      page.getByText("Metrics are not configured yet"),
    ).toBeVisible()
  })

  test("Member is denied Users and Metrics by direct navigation, and keeps their session", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()

    await createUser({ email, password })
    await logInUser(page, email, password)

    await expect(page.getByRole("link", { name: "Users" })).not.toBeVisible()
    await expect(
      page.getByRole("link", { name: "Metrics" }),
    ).not.toBeVisible()

    await page.goto("/metrics")
    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()

    await page.goto("/admin")
    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()

    // The redirect is an access decision, not a session failure: the
    // Member is still logged in and can reach a page they do own.
    await page.goto("/settings")
    await expect(page).toHaveURL("/settings")
    await expect(page.getByRole("tab", { name: "My profile" })).toBeVisible()
  })

  test("Manager demoted to Member loses an already-open Metrics page and keeps their session", async ({
    page,
  }) => {
    const email = randomEmail()
    const password = randomPassword()
    const manager = await createManagerUser({ email, password })

    await logInUser(page, email, password)
    await page.goto("/metrics")

    // Wait for the real API response before demoting, so losing it
    // afterward proves the already-displayed content was removed — not
    // just that it never appeared in the first place.
    await expect(
      page.getByText("Metrics are not configured yet"),
    ).toBeVisible()

    await updateUserRole({ userId: manager.id, role: "member" })
    await refetchCurrentUser(page)

    await page.waitForURL("/?accessDenied=true")
    await expect(page).toHaveURL("/?accessDenied=true")
    await expect(
      page.getByText("You don't have access to this page"),
    ).toBeVisible()
    await expect(
      page.getByText("Metrics are not configured yet"),
    ).not.toBeVisible()

    const accessToken = await page.evaluate(() =>
      localStorage.getItem("access_token"),
    )
    expect(accessToken).not.toBeNull()
  })
})
