/** A rectangle in the window's CSS pixels, with its edges as `getBoundingClientRect` gives them. */
export interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** An element the page pins to the window with `position: fixed` or `sticky`, named by its tag and classes. */
export interface Pinned {
  readonly name: string;
  readonly position: string;
  readonly box: Box;
}

/** Where a captured element and each shown element pinned to the window outside it are drawn, at the page's current scroll. */
export interface Layering {
  readonly target: Box;
  readonly pinned: ReadonlyArray<Pinned>;
}

/**
 * Why a picture of the element `selector` names would show another element drawn across it: one message for each pinned
 * element whose box shares area with the element's. A picture taller than the window is drawn beyond it with each pinned
 * element where the window is scrolled to, so a pinned element over the element's box is in the picture
 * (jive-sh/docs#36). Empty when none is; boxes that only touch share no area.
 */
export const occlusions = (input: { readonly selector: string; readonly layering: Layering }): ReadonlyArray<string> => {
  const { selector, layering } = input;
  const { target } = layering;
  return layering.pinned.flatMap((pin) => {
    const top = Math.max(pin.box.top, target.top);
    const bottom = Math.min(pin.box.bottom, target.bottom);
    const across = Math.min(pin.box.right, target.right) > Math.max(pin.box.left, target.left);
    if (bottom <= top || !across) return [];
    const from = Math.round(top - target.top);
    const to = Math.round(bottom - target.top);
    return [`${pin.name} (position: ${pin.position}) is drawn over ${selector} from ${from}px to ${to}px below its top`];
  });
};
