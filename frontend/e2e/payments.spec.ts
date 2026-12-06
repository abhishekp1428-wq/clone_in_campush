// Buying a plan on our own payment page: the app opens the page outside itself
// (here, a new tab), the student pays there (the E2E server has no Razorpay, so
// the page simulates the payment), and the app, which only watches the order,
// shows the result the moment the server confirms it.
import { expect, test } from "./support/test";
import { mailFor } from "./support/auth";
import { apiStudent } from "./support/students";

const CAMPUS = "e2e-payments.ac.in";

test("a plan bought on the payment page shows up in the app by itself", async ({ browser }) => {
  test.setTimeout(120_000);
  const app = await apiStudent(browser, CAMPUS, { name: "Riya Payer" });
  await app.goto("/plan");

  // Each paid plan carries its own Buy button.
  const buy = app.getByRole("button", { name: /Get Crush · ₹49/ });
  await expect(buy).toBeEnabled();
  await expect(app.getByRole("button", { name: /Get Crush\+ · ₹99/ })).toBeEnabled();

  const [payPage] = await Promise.all([app.context().waitForEvent("page"), buy.click()]);
  await expect(app.getByText("Finish paying in your browser")).toBeVisible();

  // The payment page: what is being bought, for which account, and no key left in the address.
  await payPage.waitForLoadState();
  await expect(payPage.getByRole("heading", { name: "Crush" })).toBeVisible();
  await expect(payPage.getByText("₹49")).toBeVisible();
  expect(new URL(payPage.url()).hash).toBe("");

  await payPage.getByRole("button", { name: "Simulate a successful payment" }).click();
  await expect(payPage.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();

  // Back in the app, without doing anything: it updated by itself.
  await app.bringToFront();
  await expect(app.getByText("Payment confirmed")).toBeVisible({ timeout: 15_000 });
  await expect(app.getByText(/Active until/)).toBeVisible();
  await expect(app.getByRole("button", { name: /Available after/ }).first()).toBeDisabled();

  // And it's in the payment history, with its id.
  await app.goto("/payments");
  const history = app.getByRole("main");
  await expect(history.getByText("Crush", { exact: true })).toBeVisible();
  await expect(history.getByText(/^pay_local_/)).toBeVisible();
});

test("a failed attempt says why, and nothing was bought", async ({ browser }) => {
  test.setTimeout(120_000);
  const app = await apiStudent(browser, CAMPUS, { name: "Arjun Payer" });
  await app.goto("/plan");
  const [payPage] = await Promise.all([
    app.context().waitForEvent("page"),
    app.getByRole("button", { name: /Get Crush · ₹49/ }).click(),
  ]);
  await payPage.getByRole("button", { name: "Simulate a failed payment" }).click();
  await expect(payPage.getByText(/declined it/)).toBeVisible();

  await app.bringToFront();
  await expect(app.getByText("That attempt didn't go through.")).toBeVisible({ timeout: 15_000 });
  await expect(app.getByText(/haven't been charged/)).toBeVisible();

  // Giving up leaves the plans as they were.
  await app.getByRole("button", { name: "Not now" }).click();
  await expect(app.getByRole("button", { name: /Get Crush · ₹49/ })).toBeEnabled();
});

test("swaps bought on the payment page are added, receipted, and can be emailed again", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const app = await apiStudent(browser, CAMPUS, { name: "Kabir Payer" });
  const email = await app.evaluate(async () => {
    const response = await fetch("/v1/me", { credentials: "include" });
    return ((await response.json()) as { email: string }).email;
  });
  await app.goto("/plan");
  const [payPage] = await Promise.all([
    app.context().waitForEvent("page"),
    app.getByRole("button", { name: "Buy 5 swaps for ₹19" }).click(),
  ]);
  await expect(payPage.getByText("₹19")).toBeVisible();
  await payPage.getByRole("button", { name: "Simulate a successful payment" }).click();
  await expect(payPage.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();

  await app.bringToFront();
  await expect(app.getByText(/5 swaps added for ₹19/)).toBeVisible({ timeout: 15_000 });

  // The receipt went out once, and goes out again when asked for.
  const receipts = async () =>
    (await mailFor(email)).filter((mail) => mail.subject === "5 swaps added · ₹19 paid").length;
  await expect.poll(receipts, { timeout: 15_000 }).toBe(1);
  await app.goto("/payments");
  await app.getByRole("button", { name: "Email my receipt" }).click();
  await expect(app.getByText("Receipt sent", { exact: true })).toBeVisible();
  await expect.poll(receipts, { timeout: 15_000 }).toBe(2);
});

test("a payment in progress is picked up again after the app reloads", async ({ browser }) => {
  test.setTimeout(120_000);
  const app = await apiStudent(browser, CAMPUS, { name: "Meher Payer" });
  await app.goto("/plan");
  const [payPage] = await Promise.all([
    app.context().waitForEvent("page"),
    app.getByRole("button", { name: /Get Crush · ₹49/ }).click(),
  ]);
  // Android may close the app while the student is in the browser.
  await app.reload();
  await expect(app.getByText("Finish paying in your browser")).toBeVisible();

  await payPage.getByRole("button", { name: "Simulate a successful payment" }).click();
  await app.bringToFront();
  await expect(app.getByText("Payment confirmed")).toBeVisible({ timeout: 15_000 });
});
