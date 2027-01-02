import { describe, expect, test } from "bun:test";
import { occlusions, type Box, type Pinned } from "./occlusion";

const SHOWCASE = "[data-jive-workflow-showcase]";

/** Starlight's header as the built docs of cd027e2 pin it: 4rem high on a laptop's window, 3.5rem on a phone's. */
const header = (box: Box): Pinned => ({ name: "header.header.astro-yntsjkba", position: "fixed", box });
const DESKTOP_HEADER = header({ top: 0, bottom: 64, left: 0, right: 1440 });
const PHONE_HEADER = header({ top: 0, bottom: 56, left: 0, right: 390 });

/** The showcase at each viewport, 1329 and 1793 CSS pixels high as captured in run 53256181895, with its top at `top`. */
const desktopShowcase = (top: number): Box => ({ top, bottom: top + 1329, left: 180, right: 1260 });
const phoneShowcase = (top: number): Box => ({ top, bottom: top + 1793, left: 16, right: 374 });

describe("occlusions", () => {
  test.each([
    { name: "the header above a laptop's showcase scrolled below Starlight's 5.5rem scroll padding", target: desktopShowcase(88), pinned: [DESKTOP_HEADER] },
    { name: "the header above a phone's showcase scrolled below Starlight's 5rem scroll padding", target: phoneShowcase(80), pinned: [PHONE_HEADER] },
    { name: "the header's bottom edge touching the showcase's top", target: desktopShowcase(64), pinned: [DESKTOP_HEADER] },
    { name: "a pinned element beside the showcase", target: desktopShowcase(-86), pinned: [header({ top: 0, bottom: 900, left: 1300, right: 1440 })] },
    { name: "a pinned element not shown, with no box", target: desktopShowcase(-86), pinned: [header({ top: 0, bottom: 0, left: 0, right: 0 })] },
    { name: "no pinned element", target: desktopShowcase(-86), pinned: [] },
  ])("finds none for $name", ({ target, pinned }) => {
    expect(occlusions({ selector: SHOWCASE, layering: { target, pinned } })).toEqual([]);
  });

  test.each([
    { name: "a laptop's window", target: desktopShowcase(-86), pinned: [DESKTOP_HEADER], from: 86, to: 150 },
    { name: "a phone's window", target: phoneShowcase(-377), pinned: [PHONE_HEADER], from: 377, to: 433 },
  ])("reports the header drawn across the showcase's route-traced picture in $name, as jive-sh/docs#36 found it", ({ target, pinned, from, to }) => {
    expect(occlusions({ selector: SHOWCASE, layering: { target, pinned } })).toEqual([
      `header.header.astro-yntsjkba (position: fixed) is drawn over ${SHOWCASE} from ${from}px to ${to}px below its top`,
    ]);
  });

  test("reports the header over the showcase's top when the showcase is scrolled to the window's top", () => {
    expect(occlusions({ selector: SHOWCASE, layering: { target: desktopShowcase(0), pinned: [DESKTOP_HEADER] } })).toEqual([
      `header.header.astro-yntsjkba (position: fixed) is drawn over ${SHOWCASE} from 0px to 64px below its top`,
    ]);
  });

  test("reports each pinned element over the showcase, and only those", () => {
    const toolbar: Pinned = { name: "div.toolbar", position: "sticky", box: { top: 840, bottom: 900, left: 200.4, right: 1000 } };
    const aside: Pinned = { name: "aside.note", position: "fixed", box: { top: 100, bottom: 200, left: 1280, right: 1440 } };
    expect(occlusions({ selector: SHOWCASE, layering: { target: desktopShowcase(-86), pinned: [DESKTOP_HEADER, aside, toolbar] } })).toEqual([
      `header.header.astro-yntsjkba (position: fixed) is drawn over ${SHOWCASE} from 86px to 150px below its top`,
      `div.toolbar (position: sticky) is drawn over ${SHOWCASE} from 926px to 986px below its top`,
    ]);
  });
});
