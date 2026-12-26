import "./arktype.config.ts";
import { type } from "arktype";
import { describe, expect, it } from "vitest";
import { SafePath } from "./endpoints.ts";
import { HttpUrl } from "./formats.ts";
import { PushSubscription } from "./schemas.ts";

describe("push subscriptions", () => {
  const keys = { p256dh: "k", auth: "a" };
  it.each([
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://169.254.169.254/latest/meta-data",
    "https://localhost:5432/x",
    "https://10.0.0.5/x",
    // A public name can resolve to the server's own network, so only push services pass.
    "https://internal.attacker.example/x",
    "https://fcm.googleapis.com.attacker.example/x",
    "https://evilpush.apple.com.example/x",
    "https://notpush.apple.com/x",
  ])("refuses %s, which is not a browser push service", (endpoint) => {
    expect(!(PushSubscription({ endpoint, keys }) instanceof type.errors)).toBe(false);
  });
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("accepts %s", (endpoint) => {
    expect(!(PushSubscription({ endpoint, keys }) instanceof type.errors)).toBe(true);
  });
});

describe("SafePath", () => {
  it.each(["/import", "/classes/s1/gradebook?tab=import", "/a/b#c"])("keeps %s", (path) => {
    expect(!(SafePath(path) instanceof type.errors)).toBe(true);
  });
  it.each([
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "https://evil.com",
    "import",
    "",
    `/${"a".repeat(500)}`,
  ])("refuses %j", (path) => {
    expect(!(SafePath(path) instanceof type.errors)).toBe(false);
  });
});

describe("HttpUrl", () => {
  it.each(["https://example.org/a", " HTTP://example.org "])("accepts %s", (url) => {
    expect(HttpUrl(url)).not.toBeInstanceOf(type.errors);
  });
  // Without "//" a link opens a page inside the app.
  it.each(["https:example.org", "http:/example.org/a", "javascript:alert(1)"])(
    "refuses %s",
    (url) => {
      expect(HttpUrl(url)).toBeInstanceOf(type.errors);
    },
  );
});
