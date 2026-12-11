import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * Full inbound flow with the live local model. The message is generated per run (random ZIP from the
 * demo service area + random weekday), so the AI cannot have seen this exact text before.
 */
test("message → local AI → score → breakdown → status persists → dashboard", async ({ page }) => {
  const towns = [["Red Bank", "07701"], ["Freehold", "07728"], ["Edison", "08817"], ["Brick", "08723"]];
  const [town, zip] = towns[Math.floor(Math.random() * towns.length)];
  const day = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"][Math.floor(Math.random() * 5)];
  const tag = Date.now().toString(36);
  const message = `Hi, this is Casey (ref ${tag}). I need my lawn mowed every week at my house in ${town} ${zip}. ` +
    `Could someone come out ${day}? Email casey.${tag}@example.com.`;

  await login(page);
  await page.goto("/capture");
  await page.getByLabel("Message", { exact: true }).fill(message);
  await page.getByRole("button", { name: "Process with local AI" }).click();

  // Real processing: wait for the result card produced from the backend, not a canned response.
  const opened = page.getByRole("link", { name: /Open lead details/ });
  await expect(opened).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText("Lawn mowing").first()).toBeVisible();
  await opened.click();

  await expect(page).toHaveURL(/\/leads\/\d+/);
  const leadUrl = page.url();
  await expect(page.getByText(message)).toBeVisible();
  await expect(page.getByText("Deterministic decision")).toBeVisible();
  await expect(page.getByText(/Total/)).toBeVisible();
  await expect(page.getByText(`casey.${tag}@example.com`).first()).toBeVisible();

  // Status update persists across a full reload (database, not client state).
  const status = page.getByRole("combobox").first();
  await status.selectOption("contacted");
  await expect(page.getByText("Status set to Contacted")).toBeVisible();
  await page.goto(leadUrl);
  await expect(page.getByRole("combobox").first()).toHaveValue("contacted");

  // The lead is counted on the dashboard and appears in the All Leads search.
  await page.goto(`/leads`);
  await page.getByLabel("Search leads").fill(tag);
  await expect(page.getByRole("link", { name: /Casey/ }).first()).toBeVisible();
});

/**
 * The customer chats on the public home page with no account and no submit step. The live model replies
 * (streamed), and the lead is created, processed and visible to staff automatically.
 */
test("customer conversation on / → AI replies → lead captured and processed automatically", async ({ page, browser }) => {
  const towns = [["Red Bank", "07701"], ["Freehold", "07728"], ["Edison", "08817"], ["Brick", "08723"]];
  const [town, zip] = towns[Math.floor(Math.random() * towns.length)];
  const tag = Date.now().toString(36);
  const name = `Jordan ${tag}`;

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "How can I help you today?" })).toBeVisible();
  const box = page.getByLabel("Message Lawn Buddies");
  const log = page.getByRole("log", { name: "Conversation" });
  const replies = log.locator('[data-role="assistant"]');

  async function say(text: string, n: number) {
    await box.fill(text);
    await box.press("Enter");
    await expect(log.getByText(text)).toBeVisible();
    // Wait for the n-th reply to finish streaming (caret gone, send button back).
    await expect(replies).toHaveCount(n, { timeout: 120_000 });
    await expect(log.locator(".stream-caret, .typing-dots")).toHaveCount(0, { timeout: 120_000 });
  }

  await say(`Hi! I need weekly lawn mowing at my house in ${town} ${zip}.`, 1);
  // The request is saved without any button press.
  await expect(page.getByText(/Your request is saved/)).toBeVisible({ timeout: 30_000 });
  const ref = (await page.getByText(/LB-\d{5}/).first().textContent())!.match(/LB-(\d{5})/)![1];
  await say(`My name is ${name}, email jordan.${tag}@example.com.`, 2);
  for (const t of await replies.allTextContents()) expect(t.trim().length).toBeGreaterThan(3);

  // With everything else known, the assistant asks for a day and time and offers free slots.
  await expect(replies.last()).toContainText(/What day and time/);
  await page.screenshot({ path: "../.playwright-mcp/booking-1-asks-time.png" });
  await page.getByRole("list", { name: "Available times" }).getByRole("button").first().click();

  // The appointment pops up with a confirmation, then stays in the conversation.
  const popup = page.getByRole("dialog", { name: "You're booked!" });
  await expect(popup).toBeVisible({ timeout: 120_000 });
  await expect(popup).toContainText(name);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: "../.playwright-mcp/booking-2-popup.png" });
  const apptRef = (await popup.textContent())!.match(/APT-\d{5}/)![0];
  await popup.getByRole("button", { name: "Done" }).click();
  await expect(popup).toBeHidden();
  await expect(log.getByText("Appointment booked")).toBeVisible();
  await page.screenshot({ path: "../.playwright-mcp/booking-3-chat.png" });
  // Customers never see scores or classifications.
  await expect(page.getByText(/score|priority|qualified|classification/i)).toHaveCount(0);

  // Optional human handoff does not block anything.
  await page.getByRole("button", { name: "Contact a specialist" }).click();
  await expect(page.getByRole("button", { name: /Team notified/ })).toBeVisible();

  // Staff side (separate browser context = separate cookies): the lead exists and gets processed.
  const staff = await (await browser.newContext()).newPage();
  await login(staff);
  // The lead is re-processed each time the conversation adds facts; reload until the latest run is shown.
  await expect(async () => {
    await staff.goto(`/leads/${Number(ref)}`);
    await expect(staff.getByText("Deterministic decision")).toBeVisible({ timeout: 5_000 });
    await expect(staff.getByText(`jordan.${tag}@example.com`).first()).toBeVisible({ timeout: 2_000 });
    await expect(staff.getByText(/asked in the chat to talk to a person/)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 180_000, intervals: [3_000] });
  await staff.goto("/conversations");
  await expect(staff.getByText("Wants a person").first()).toBeVisible();
  // The admin panel lists the booked appointment, on its own page and on the dashboard.
  await staff.setViewportSize({ width: 1440, height: 900 });
  await staff.goto("/appointments");
  await expect(staff.getByRole("listitem").filter({ hasText: apptRef })).toContainText(name);
  await staff.screenshot({ path: "../.playwright-mcp/booking-4-admin.png" });
  await staff.goto("/dashboard");
  await expect(staff.getByText(/Booked appointments/)).toBeVisible();
});

test("old /chat link redirects to the assistant home page", async ({ page }) => {
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "How can I help you today?" })).toBeVisible();
});

test("staff pages redirect to login when signed out", async ({ page }) => {
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/login/);
});
