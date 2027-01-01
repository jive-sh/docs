import { describe, test as bunTest, expect } from "bun:test";
import { Effect } from "effect";
import sharp from "sharp";
import { VIEWPORTS } from "./plan";
import { hasPngSignature, sizeProblems, sizeRange, verifyPng, type Size } from "./png";

/** A test whose body runs on the Effect runtime, as the capture does; a failure fails the test. */
const test = (name: string, body: () => Effect.fn.Return<void, unknown>) => {
  bunTest(name, async () => {
    await Effect.runPromise(Effect.fn(body)());
  });
};

const [phone] = VIEWPORTS;
const PHONE_WINDOW = sizeRange({ extent: "viewport", viewport: phone });
const BACKGROUND = { r: 23, g: 24, b: 28 };
const NOISE = { type: "gaussian", mean: 128, sigma: 40 } as const;

/** A PNG of noise, as varied in colour as a rendered page. */
const noisyPicture = (size: Size) => {
  const create = { ...size, channels: 3, background: BACKGROUND, noise: NOISE } as const;
  return Effect.promise(() => sharp({ create }).png().toBuffer());
};

/** A PNG of one colour, as a page that never painted. */
const flatPicture = (size: Size) => {
  const create = { ...size, channels: 3, background: BACKGROUND } as const;
  return Effect.promise(() => sharp({ create }).png().toBuffer());
};

describe("sizeRange", () => {
  bunTest("is a phone's window at twice its CSS size", () => {
    expect(PHONE_WINDOW).toEqual({ min: { width: 780, height: 1688 }, max: { width: 780, height: 1688 } });
  });

  bunTest("lets a full page be taller than the window, never wider", () => {
    const range = sizeRange({ extent: "fullPage", viewport: phone });
    const tooWideAndShort = ["is 800 pixels wide, not 780-780", "is 1000 pixels high, not at least 1688"];
    expect(sizeProblems({ size: { width: 780, height: 20000 }, range })).toEqual([]);
    expect(sizeProblems({ size: { width: 800, height: 1000 }, range })).toEqual(tooWideAndShort);
  });
});

describe("verifyPng", () => {
  test("opens a rendered picture of the window's size", function* () {
    const bytes = yield* noisyPicture({ width: 780, height: 1688 });
    expect(hasPngSignature(bytes)).toBe(true);
    expect(yield* verifyPng(bytes, PHONE_WINDOW)).toEqual({ width: 780, height: 1688 });
  });

  test("refuses a picture of one colour", function* () {
    const bytes = yield* flatPicture({ width: 780, height: 1688 });
    expect(yield* Effect.flip(verifyPng(bytes, PHONE_WINDOW))).toBe("is one flat colour, not a rendered page");
  });

  test("refuses a picture of another size", function* () {
    const bytes = yield* noisyPicture({ width: 390, height: 844 });
    const problem = yield* Effect.flip(verifyPng(bytes, PHONE_WINDOW));
    expect(problem).toBe("is 390 pixels wide, not 780-780 and is 844 pixels high, not 1688-1688");
  });

  test("refuses a file that is not a PNG", function* () {
    const bytes = new TextEncoder().encode("<!doctype html><title>Jive</title>");
    expect(hasPngSignature(bytes)).toBe(false);
    expect(yield* Effect.flip(verifyPng(bytes, PHONE_WINDOW))).toBe("is not a PNG file");
  });

  test("refuses a PNG cut short", function* () {
    const bytes = yield* noisyPicture({ width: 780, height: 1688 });
    const problem = yield* Effect.flip(verifyPng(bytes.subarray(0, 64), PHONE_WINDOW));
    expect(problem).toStartWith("does not decode as a PNG");
  });
});
