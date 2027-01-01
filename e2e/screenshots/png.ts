import { Effect, Option } from "effect";
import sharp from "sharp";
import type { Extent, Viewport } from "./plan";

/** The size of a PNG in device pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The smallest and largest size, in device pixels, a capture of an extent may have at a viewport. */
export interface SizeRange {
  readonly min: Size;
  readonly max: Size;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Below this standard deviation in every channel, a picture is one flat colour: a page that never painted, not a page
 * with text on it. A rendered page of Jive's docs is far above it in at least one channel.
 */
const FLAT_STANDARD_DEVIATION = 2;

/** Whether `bytes` start with the eight bytes every PNG file starts with. */
export const hasPngSignature = (bytes: Uint8Array): boolean =>
  PNG_SIGNATURE.every((byte, index) => Option.contains(Option.fromUndefinedOr(bytes[index]), byte));

/**
 * The sizes a capture may have: a full page is the window's width and at least its height; the window is exactly its size;
 * an element fits in the window's width and may be taller than the window.
 */
export const sizeRange = (input: { readonly extent: Extent; readonly viewport: Viewport }): SizeRange => {
  const width = input.viewport.width * input.viewport.scale;
  const height = input.viewport.height * input.viewport.scale;
  if (input.extent === "fullPage") return { min: { width, height }, max: { width, height: Number.POSITIVE_INFINITY } };
  if (input.extent === "viewport") return { min: { width, height }, max: { width, height } };
  return { min: { width: 1, height: 1 }, max: { width, height: Number.POSITIVE_INFINITY } };
};

/** Why a picture's size is outside its range, or none when it is inside. */
export const sizeProblems = (input: { readonly size: Size; readonly range: SizeRange }): ReadonlyArray<string> => {
  const { size, range } = input;
  const heightRange = range.max.height === Number.POSITIVE_INFINITY ? `at least ${range.min.height}` : `${range.min.height}-${range.max.height}`;
  const widthFits = size.width >= range.min.width && size.width <= range.max.width;
  const heightFits = size.height >= range.min.height && size.height <= range.max.height;
  return [
    ...(widthFits ? [] : [`is ${size.width} pixels wide, not ${range.min.width}-${range.max.width}`]),
    ...(heightFits ? [] : [`is ${size.height} pixels high, not ${heightRange}`]),
  ];
};

const decoding = <A>(run: () => Promise<A>): Effect.Effect<A, string> =>
  Effect.tryPromise({ try: run, catch: (error) => `does not decode as a PNG: ${error instanceof Error ? error.message : String(error)}` });

/**
 * Checks that `bytes` are a PNG that opens: it has the PNG signature, decodes in full, has a size in `range`, and is not
 * one flat colour. Fails with what is wrong, phrased to follow the file's name.
 */
export const verifyPng = Effect.fn(function* (bytes: Uint8Array, range: SizeRange): Effect.fn.Return<Size, string> {
  if (!hasPngSignature(bytes)) return yield* Effect.fail("is not a PNG file");
  const image = sharp(bytes);
  const metadata = yield* decoding(() => image.metadata());
  if (metadata.format !== "png") return yield* Effect.fail(`decodes as ${String(metadata.format)}, not png`);
  if (typeof metadata.width !== "number" || typeof metadata.height !== "number") return yield* Effect.fail("reports no image dimensions");
  const stats = yield* decoding(() => image.stats());
  const size = { width: metadata.width, height: metadata.height };
  const problems = sizeProblems({ size, range });
  if (problems.length > 0) return yield* Effect.fail(problems.join(" and "));
  if (stats.channels.every((channel) => channel.stdev < FLAT_STANDARD_DEVIATION)) return yield* Effect.fail("is one flat colour, not a rendered page");
  return size;
});
