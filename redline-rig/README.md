# Redline Review

Interactive CAD revision walkthrough of a fictional offshore platform. The six changes and both drawing revisions are authored demonstration data. This experience does not import DWG files, run a CAD kernel or certify engineering work.

## Run

Use Node 22.12+ with npm. From this folder run `npm ci` on a fresh checkout, then `npm run dev`. Run `npm run check` for strict TypeScript, `npm run build` for the static site and `npm run preview` to test the production build. Serve the output over HTTP. WebGL 2 is required for the tour. The browser gets fonts, geometry and audio locally. No API keys or model downloads are needed.

## Explore

- Enter from the drafting sheets or Start Experience. Scroll, swipe vertically, use the arrow keys or choose a numbered stop. Hover to adjust the viewing angle.
- Press R or use the top switch. The same camera and selected zone stay active. Open a plus marker or Inspect details, then Escape to close.
- Try the view switch with a drawer open. Check the 240 mm wall shift at zone 3 and the reversed brace at zone 4. The physical geometry is in metres.
- Sound starts off. Finish at zone 5. Open the note, click to stamp, choose a sticker and replay. Session data stays in memory. Reduced motion uses discrete stops and freezes the sea.

## Engineering

The app reducer controls navigation. RigEngine owns animation, projection, WebGL resources and input. RigMaterialRegistry pairs merged steel components with paper fills and precomputed edge segments. The uniform controls a screen-space wipe. An optional GLB may be supplied as the third argument to the RigEngine constructor. Use metre units, Y up, the sea at Y=0 and a matching origin. Put optional Draco decoder files at public/draco/ for compressed assets. Each static mesh may carry glTF extras matching Part in buildOilRig.ts. Set diff to an issue ID and ghost to true for old footprints. Re-author pin coordinates and camera curves if the dimensions change.

## Checks

For a repeatable smoke test, run the dev server on localhost:5173. Install Playwright Core separately in the test environment and set BROWSER to a Chromium executable. Run `node smoke.cjs all`, `node smoke.cjs mobile` and `node smoke.cjs motion`. Captures go to the ignored qa directory.
