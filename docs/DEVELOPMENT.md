# Atelier — developer notes

Students drop their plans, sections, elevations and renders. Atelier turns them into a print-ready presentation board (A0–A3, up to 300 DPI, PDF/PNG/JPG). Everything runs in the browser: it's free, needs no account, and images never leave the computer.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ (host on Netlify, Vercel, GitHub Pages…)
```

## How it works

| Part | File |
| --- | --- |
| Image import, auto-trim of white margins, drawing-type detection, colour extraction | `src/lib/images.ts` |
| Layout engine: 4 designed families + "From real boards" (built from the annotated posters) | `src/lib/layout.ts` |
| Text wrapping and fitting (the same line breaks on screen and in print) | `src/lib/text.ts` |
| Canvas renderer used for export | `src/lib/render.ts`, `src/lib/exporter.ts` |
| Free offline copy writer, plus optional Gemini with the user's own free key | `src/lib/writer.ts` |
| Themes and font pairs | `src/lib/styles.ts` |
| Autosave (IndexedDB) | `src/lib/store.ts` |
| UI (English / Arabic) | `src/components/*`, `src/lib/i18n.ts` |

### Layout engine rules
- **Drawings are never cropped.** Plans, sections, elevations, site plans and diagrams always keep their proportions. Only renders are cropped, and the student can adjust the crop by double-clicking the render.
- **Justified-row packing.** Images are arranged in rows using a dynamic-programming partition, so the board fills its grid without gaps.
- **Hero balancing.** The main render's height is chosen so that the drawings below fit with no gaps.
- **Learned templates.** `npm run templates` turns `../Implementation/annotations/*.xml` into `src/lib/templates.json`. It snaps edges to a grid, closes small gaps and strips the original posters' margins. The engine uses each template's zones (hero, title, text) and packs the drawings into the remaining zones. To add more real boards, annotate them the same way and re-run the script.

### Dev QA helpers (dev mode only)
In the browser console:
- `__grid([{family:'sidebar', theme:'charcoal'}, …], 'name')` renders contact sheets of the saved project into `.snaps/`.
- `__ranked()` lists the best-matching templates.

## Free editor (Photopea / Canva style) — `src/editor/`
- Layers: images, text, shapes, brush strokes, vector elements · groups (Ctrl+G) · lock / hide / reorder.
- Masks: 17 shape frames, soft fades, painted masks (eraser), Photoshop clipping masks (Ctrl+Alt+G).
- Rulers in mm, draggable guides, column grid, snapping (Ctrl+R, Ctrl+', Ctrl+;).
- Brush (B) and eraser (E; Alt restores a mask) — paint layers trim to their strokes.
- Image adjustments, presets, blend modes, shadows, crop, flip.
- PSD import (`psd.ts`, ag-psd): layers, groups, editable text, masks, clipping, blend modes.
- Uploaded fonts (`lib/fonts.ts`) stored in IndexedDB and used everywhere, including PSD import.
- Architectural elements (`elements.ts`): north arrows, scale bar, section/level markers, people, trees…

## Poster → template — `src/template/`
`detect.ts` finds text (letters → lines → paragraphs), pictures (busy areas, XY-cut, seam-grown frames)
and the logo. `Wizard.tsx` lets students fix the result (magic frame click, draw, retype areas).
`build.ts` wipes the old text (inpainting) and creates drop-in image slots and live text.

## Designer templates — `src/presets/`
18 layouts (`LAYOUTS` in `index.ts`), each with a few colour/type styles. The gallery shows one card per layout; the dots under a card switch its style, and any of the 992 palettes can recolour all of them. Built with the design kit (`kit.ts`).
Dev QA: `__presetSheets(0, 25)`, `__detectRefs()`, `__tplSheet(['1.jpg'])` (reference posters in `.snaps/refs/`).

## Polish round
- Free-shape masks (`lib/shapes.ts` customPath): drag every corner, add/remove points, sharp or smooth.
- Right-click menu: front/back ordering, duplicate, lock, free shape, crop, delete.
- Shadows: presets, angle/distance, opacity; collapsible panels; focus mode (Tab).
- Autosave: persistent storage, flush on tab hide/close, "Saved ✓" indicator.
- Web images (`lib/webimport.ts`): Ctrl+V paste, drag from other tabs, image/Pinterest links.
- Export: WebP, paper size, bleed + crop marks, quality, transparent PNG, B/W, file name.
- Template re-entry: add new areas to an existing poster template without losing edits.
- OCR (`template/ocr.ts`, tesseract.js, Apache-2.0): precise text areas with the original words.
- 992 colour palettes (nice-color-palettes, MIT) for templates and auto layouts; 68 templates.
- Hover help on every control (`components/Tooltips.tsx`).

## Photoshop jobs in one click — `src/editor/phototools.ts`
Every tool writes a new PNG into the same frame; the original picture is kept and Ctrl+Z brings it back.
- **Paint bucket (G)**: click a room of a plan to colour it. Multiply keeps lines, hatching and texture; small gaps (door openings) are closed so colour stays in the room.
- **Magic eraser (W)**: click a flat background or sky to make it transparent.
- **Remove white**: the paper behind a plan/section/sketch becomes transparent (colour-to-alpha, anti-aliasing kept). **Line colour** also repaints every line.
- **Replace sky**: region growing from the top edge, stopped by colour edges, then a per-column skyline smoothed with a median; five gradient skies with horizon haze.
- **Auto enhance** (levels + vibrance) and **Sketch look** (colour-dodge pencil).
- **Board textures**: procedural paper, film grain, concrete, watercolour, laid over the board with the right blend mode.

## Photos of printed boards — `src/template/rectify.ts`
A phone photo of a board on a wall is found (largest four-sided area that differs from the photo's border), and straightened with a homography before the layout copy runs.

## Measuring detection
- `npm run xmlgt` turns `../Implementation/annotations/*.xml` into `src/dev/xmlgt.json` (39 real boards; copy the images into `.snaps/refs/xml/`).
- Start the **atelier-eval** launch config (port 5174, no hot reload, so edits don't kill a long run) and call `__evalXml({ ocr: true })` in the console. It scores pixel coverage of pictures and text against the annotations (mean `F`, `imgR`, `imgP`, `txtR`, `txtBad`). OCR results are cached in IndexedDB.

### Detection passes added in the accuracy rounds (`src/template/`)
- **Light text on dark** (`ocr.ts`): on boards with dark areas, the dark regions are OCR'd again as a negative; only confident, word-shaped results are kept.
- **Display lettering** (`pipeline.ts` `picturesThatRead`): pictures shaped like a text line, very wide "logos" and rows of letter-sized pictures are read up close (retrying with thickened strokes, joining spaced letters). Only real words that span the shape turn it into text.
- **Text on pictures**: misread texture (window rows, tiles) is dropped, small labels inside line drawings go to the drawing, real titles over renders stay text. Pieces nested inside a bigger line drawing are folded into it.
- The benchmark caches page OCR and close-up readings in IndexedDB, so a full run takes about a minute once they're filled.
- **Watercolour / soft drawings** (`engine.ts` `contentMask`): faint washes connected to real ink count as part of the drawing (true hysteresis), but only within ~2.5% of the board width of that ink, so colour clouds don't glue separate drawings together.
- **Page-spanning groups**: a group covering more than half the page is split again ignoring the page edge (scan borders) and letting hairlines cross gutters. A full-page photo-like group is kept as the board's **background picture** (at the back), so photo boards get a swappable background.

## Learned layout model — `src/template/layoutModel.ts`, `layout.worker.ts`, `fuse.ts`
The wizard runs **Docling Heron** (IBM Research, Apache-2.0; RT-DETRv2 trained on DocLayNet) in a Web Worker with onnxruntime-web, alongside OCR. The ~170 MB model is fetched once from Hugging Face and kept in Cache Storage; if it can't load, the pixel method runs alone.
`fuse.ts` combines it with the pixel pipeline: the model decides what is a picture and what is text; panel boxes around several pictures are dropped (unless the space between them is a busy photo); a page-sized box over several line drawings is dropped; OCR keeps the words; pixels snap the edges; the pixel detector only fills gaps (and keeps a photo board's background). Text areas the model sees but OCR can't read stay as text areas.
Benchmark: `__evalXml({ ocr: true, layout: true })` (model file read from `.snaps/models/heron/model.onnx`; results cached).

When the page pass returns one picture over the whole page and little else (a board of soft-washed drawings the model takes in as one image), the page is read again in overlapping tiles (2 across, rows by the page shape, 22% overlap); boxes cut by a tile's inner edge are dropped, and the tiles' pictures replace the page-sized one. The benchmark scores drawing names that the reference boxes include in the pictures as wrong text, so these steps show better in the wizard than in the score.

## Home page — `src/components/Landing.tsx`, `HomeParts.tsx`, `src/home.css`
Tabs: Start a board, Templates, Examples, Copy a poster, Tools. Start has one box per drawing type (renders, site, plans, sections, elevations, diagrams, sketches, logo): files added to a box get that type; files added all at once are sorted automatically and can be dragged to another box. Having images no longer forces the board open (`view` in `App.tsx`); the logo on the board screens leads back home. Examples are built live from the sample project (drawn once per visit, shared with "Try a sample project").

## Shuffle
The layout seed now uses mulberry32 (neighbouring seeds were nearly identical before, so Shuffle showed the same board). A shuffled board reorders the drawings by type group and varies the hero size; the Shuffle button tries further seeds until the image boxes actually move, then moves to the next layout style.

## Fonts
25 type pairs in `FONTS` (`src/lib/styles.ts`), 8 of them Arabic (Reem Kufi, Cairo, Tajawal, El Messiri, Amiri, Lalezar, Changa, Aref Ruqaa). `FONT_FAMILIES` feeds the editor font menu and PSD font matching. All from Google Fonts (OFL).
