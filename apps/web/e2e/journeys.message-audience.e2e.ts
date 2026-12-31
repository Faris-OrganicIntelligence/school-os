import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { open, test } from "./people.ts";

test("the header and palette choose the audience without sharing drafts @staffing", async ({
  as,
}) => {
  const teacher = await as("staff-math");
  await open(teacher, "/");
  const header = teacher
    .getByRole("banner")
    .getByRole("button", { name: "New message", exact: true });
  await header.press("Enter");
  const audience = teacher.getByRole("dialog", { name: "Who is this for?" });
  await expect(audience.getByRole("button", { name: /A family/ })).toContainText(
    "Parents of your students will read it",
  );
  await audience.getByRole("button", { name: /Staff only/ }).press("Enter");
  const staff = teacher.getByRole("dialog", { name: "New staff message" });
  await staff.getByRole("button", { name: /^Grade 6 team/ }).click();
  await staff
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Staff draft for this test");
  await teacher.keyboard.press("Escape");
  await expect(staff).toBeHidden();

  await teacher.keyboard.press("Control+k");
  const palette = teacher.getByRole("dialog").filter({ has: teacher.getByRole("combobox") });
  await palette.getByRole("combobox").fill("New message");
  await palette.getByRole("option", { name: "New message" }).click();
  await audience.getByRole("button", { name: /A family/ }).click();
  const family = teacher.getByRole("form", { name: "New message" });
  const familyText = family.getByRole("textbox", { name: "Message", exact: true });
  await expect(familyText).toHaveValue("");
  await familyText.fill("Family draft for this test");

  await header.click();
  await audience.getByRole("button", { name: /Staff only/ }).click();
  await staff.getByRole("button", { name: /^Grade 6 team/ }).click();
  await expect(staff.getByRole("textbox", { name: "Message", exact: true })).toHaveValue(
    "Staff draft for this test",
  );
  await teacher.keyboard.press("Escape");
  await expect(familyText).toHaveValue("Family draft for this test");

  const billing = await as("staff-billing", { phone: true });
  await open(billing, "/");
  await billing.getByRole("banner").getByRole("button", { name: "New message", exact: true }).tap();
  await expect(billing.getByRole("dialog", { name: "New staff message" })).toBeVisible();
  await expect(billing.getByRole("dialog", { name: "Who is this for?" })).toHaveCount(0);

  const guardian = await as("guardian-demo-1");
  await open(guardian, "/");
  await expect(
    guardian.getByRole("banner").getByRole("button", { name: "New message" }),
  ).toHaveCount(0);
  await guardian.keyboard.press("Control+k");
  await guardian.getByRole("combobox").fill("New message");
  await expect(guardian.getByRole("option", { name: "New message" })).toHaveCount(0);
});

async function hub(page: Page, procedure: string, input: object) {
  const response = await page.request.post("/rpc/staffHub/" + procedure, {
    headers: { origin: new URL(page.url()).origin },
    data: { json: input },
  });
  expect(response.ok()).toBe(true);
  return response.json();
}

test("with Staff Hub switched off, the header takes a teacher straight to families @staffing", async ({
  as,
}) => {
  const principal = await as("staff-principal");
  await open(principal, "/");
  const { policy } = z
    .object({ json: z.object({ policy: z.looseObject({ enabled: z.boolean() }) }) })
    .parse(await hub(principal, "directory", {})).json;
  expect(policy.enabled).toBe(true);
  await hub(principal, "policy", { ...policy, enabled: false });
  try {
    const teacher = await as("staff-math", { phone: true });
    await open(teacher, "/");
    await teacher
      .getByRole("banner")
      .getByRole("button", { name: "New message", exact: true })
      .tap();
    await expect(teacher.getByRole("form", { name: "New message" })).toBeVisible();
    await expect(teacher.getByRole("dialog", { name: "Who is this for?" })).toHaveCount(0);
  } finally {
    await hub(principal, "policy", policy);
  }
});

test("a family availability failure leaves an explicit staff choice @staffing", async ({ as }) => {
  const teacher = await as("staff-math", { refused: 500 });
  await teacher.route("**/rpc/messaging/recipients", (route) => route.fulfill({ status: 500 }));
  await open(teacher, "/");
  await teacher
    .getByRole("banner")
    .getByRole("button", { name: "New message", exact: true })
    .click();
  const audience = teacher.getByRole("dialog", { name: "Who is this for?" });
  await expect(
    audience.getByRole("button", { name: /A family.*Unavailable right now/ }),
  ).toBeDisabled();
  await audience.getByRole("button", { name: /Staff only/ }).click();
  await expect(teacher.getByRole("dialog", { name: "New staff message" })).toBeVisible();
});

test("the Arabic chooser keeps Staff Hub usable after family availability fails @staffing", async ({
  as,
}) => {
  const teacher = await as("staff-math", { phone: true, language: "ar", refused: 500 });
  await teacher.route("**/rpc/messaging/recipients", (route) => route.fulfill({ status: 500 }));
  await open(teacher, "/");
  await teacher.getByRole("banner").getByRole("button", { name: "رسالة جديدة", exact: true }).tap();
  const audience = teacher.getByRole("dialog", { name: "لمن هذه الرسالة؟" });
  await expect(audience.getByRole("button", { name: /إحدى العائلات.*غير متاح الآن/ })).toBeDisabled();
  await audience.getByRole("button", { name: /للموظفين فقط/ }).tap();
  await expect(teacher.getByRole("dialog", { name: "رسالة جديدة للموظفين" })).toBeVisible();
});

test("the office can start a family message from the header chooser @staffing", async ({ as }) => {
  const office = await as("staff-office");
  await open(office, "/");
  await office
    .getByRole("banner")
    .getByRole("button", { name: "New message", exact: true })
    .click();
  const audience = office.getByRole("dialog", { name: "Who is this for?" });
  await expect(audience.getByRole("button", { name: /Staff only/ })).toBeEnabled();
  await audience.getByRole("button", { name: /A family/ }).click();
  await expect(office.getByRole("form", { name: "New message" })).toBeVisible();
});
