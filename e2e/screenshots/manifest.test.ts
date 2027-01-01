import { describe, expect, test } from "bun:test";
import { Schema } from "effect";
import { ManifestJson, type Manifest } from "./manifest";

const MANIFEST: Manifest = {
  package: { name: "@jive-sh/docs", version: "0.1.2" },
  commit: "79ed7884e2812efe8b062f3a37529c2888f484e3",
  run: { id: "53083003678", url: "https://github.com/jive-sh/docs/actions/runs/53083003678" },
  viewports: [{ name: "phone", width: 390, height: 844, scale: 2 }],
  captures: [
    {
      route: "/introduction/",
      state: "search-results",
      viewport: "phone",
      file: "introduction--search-results--phone.png",
      extent: "viewport",
      width: 780,
      height: 1688,
      sha256: "0".repeat(64),
    },
  ],
  failures: [],
};

describe("ManifestJson", () => {
  test("reads back the manifest it writes", () => {
    const text = Schema.encodeSync(ManifestJson)(MANIFEST);
    expect(Schema.decodeUnknownSync(ManifestJson)(text)).toEqual(MANIFEST);
  });

  test("refuses a commit that is not a full SHA", () => {
    const text = JSON.stringify({ ...MANIFEST, commit: "79ed788" });
    expect(() => Schema.decodeUnknownSync(ManifestJson)(text)).toThrow();
  });
});
