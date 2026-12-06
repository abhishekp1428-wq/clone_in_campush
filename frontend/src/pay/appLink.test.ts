import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ANDROID_PACKAGE, androidAppLink } from "./appLink";

describe("the link back to the Android app", () => {
  it("opens our app and no other, carries nothing, and falls back to the website", () => {
    expect(androidAppLink({ protocol: "https:", host: "pay.campuscrush.cc" })).toBe(
      "intent://open#Intent;scheme=campuscrush;package=com.campuscrush.app;" +
        "S.browser_fallback_url=https%3A%2F%2Fcampuscrush.cc%2F;end",
    );
  });

  it("is a link the Android app accepts from the browser", () => {
    // Vitest runs from frontend/.
    const app = resolve(process.cwd(), "android", "app");
    const gradle = readFileSync(resolve(app, "build.gradle"), "utf8");
    const manifest = readFileSync(resolve(app, "src", "main", "AndroidManifest.xml"), "utf8");
    expect(/applicationId\s+"([^"]+)"/.exec(gradle)?.[1]).toBe(ANDROID_PACKAGE);

    const filters = manifest.match(/<intent-filter>[\s\S]*?<\/intent-filter>/g) ?? [];
    const opener = filters.filter((filter) => filter.includes('android:scheme="campuscrush"'));
    expect(opener).toHaveLength(1);
    // Chrome only opens an app whose entry is BROWSABLE.
    expect(opener[0]).toContain('<action android:name="android.intent.action.VIEW" />');
    expect(opener[0]).toContain('<category android:name="android.intent.category.BROWSABLE" />');
    expect(opener[0]).toContain('<category android:name="android.intent.category.DEFAULT" />');
    expect(opener[0]).toContain('<data android:scheme="campuscrush" android:host="open" />');
  });
});
