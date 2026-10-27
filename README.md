# Atelier: AI architecture poster generator

**Drop your drawings, get a board.** Atelier turns an architecture student's plans, sections, elevations and renders into a print-ready presentation board (A0 to A3, up to 300 DPI). It can also copy the layout of any poster you like, and it includes a Photoshop-style editor for the final touches.

Everything runs in the browser. It is free, needs no account, and your images never leave your computer. The AI models download once and then run on your own machine.

> Graduation project by **Osama Shamout**. This version replaces the earlier Streamlit prototype (still available in this repository's git history).

![Home: each drawing type has its own box](docs/screenshots/home.jpg)

---

## What it does

### 1. Sorted upload, then an automatic board
- **One box per drawing type**: 3D renders, site plan, plans, sections, elevations, diagrams, sketches and logo. Anything you drop into a box gets that type.
- **Unsorted uploads are fine.** Drop everything at once and Atelier sorts the images itself (white-paper drawings, photos, logos). If it gets one wrong, drag the thumbnail to the right box.
- **Board layout engine.**
  - Drawings are never cropped.
  - Images are packed in justified rows with no gaps.
  - The main render's height is chosen so the drawings below it fit.
  - Five layout styles, plus templates learned from real annotated student boards.
- **Shuffle** gives a visibly different board on every press.

![The board screen](docs/screenshots/board.jpg)

### 2. Copy the layout of any poster (AI)
- Upload a poster you like, even a phone photo of a printed board on a wall. Atelier straightens it and evens out the lighting.
- An **AI layout model** finds every picture and text block:
  - The model is [Docling Heron](https://huggingface.co/docling-project/docling-layout-heron-onnx) (IBM Research, Apache-2.0; RT-DETRv2 trained on DocLayNet). It runs in a Web Worker with onnxruntime-web.
  - Its boxes are combined with OCR (tesseract.js) and a pixel-level detector, then snapped to the real edges.
  - Pages the model sees as a single picture (soft-washed drawing boards) are read again in overlapping tiles.
- Every picture box becomes a slot for one of your drawings. Every text block becomes your text.
- Detection is measured with a pixel-level benchmark on 39 annotated real boards.

![Copy a poster](docs/screenshots/copy-poster.jpg)

### 3. Designer templates and examples
- **18 different layouts**: infographic, organic, bold and collage. Each has its own colour styles, and 992 palettes can recolour any of them.
- **Live examples**: ten finished boards built from the sample project. Open one and edit everything.

![Templates](docs/screenshots/templates.jpg)
![Examples](docs/screenshots/examples.jpg)

### 4. Free editor (no Photoshop needed)
- Layers, groups, masks, blend modes, rulers, guides and snapping.
- Text, shapes, brush and eraser, plus about 5,000 architectural elements and icons.
- **One-click Photoshop jobs**:
  - Colour plan rooms with a paint bucket that keeps the lines and texture.
  - Remove the white paper behind drawings.
  - Replace the sky behind a render.
  - Auto-enhance a render, or give it a sketch look.
  - Add paper, grain, concrete or watercolour textures.
- **Opens PSD files** with their layers and editable text.
- **Segment Anything** (SlimSAM, Apache-2.0) cuts an object out with a click.

![Free editor](docs/screenshots/editor.jpg)

### 5. Text, fonts and languages
- **Full English and Arabic interface**, right-to-left included.
- **25 font pairs**, 8 of them Arabic: Reem Kufi, Cairo, Tajawal, El Messiri, Amiri, Lalezar, Changa and Aref Ruqaa. You can also upload your own fonts.
- **Project text writer**:
  - The built-in writer works offline.
  - A local AI model (Qwen 2.5 through WebLLM, WebGPU) runs in the browser.
  - Gemini can be used with your own free key.

![Arabic interface](docs/screenshots/home-ar.jpg)

### 6. Export
- A0, A1, A2, A3 or 4:5, portrait or landscape.
- PNG, JPG or PDF at up to 300 DPI. PDF can include bleed and crop marks.
- Every change is saved on your computer automatically (IndexedDB), even if the browser closes.

---

## Run it locally

You need **[Node.js](https://nodejs.org/) 18 or newer** (20 or 22 recommended). Git is optional.

```bash
# 1. Get the code
git clone https://github.com/Osama-Shamout/Professional-AI-Architectural-Poster-Generator-graduation-project.git
cd Professional-AI-Architectural-Poster-Generator-graduation-project

# 2. Install the dependencies (once)
npm install

# 3. Start the app
npm run dev
```

Open **http://localhost:5173** in Chrome, Edge or Firefox. If that port is busy, Vite picks the next free one and prints it in the terminal.

The first time you open a feature that uses a model, the browser downloads it once and keeps it:
- **Copy a poster** downloads the layout model (about 170 MB).
- **Cut-out** downloads Segment Anything.
- **Write it for me with local AI** downloads Qwen 2.5 (0.4 to 2 GB).

After that, these features work offline. The local text model needs a browser with WebGPU (recent Chrome or Edge).

### Build a static site

```bash
npm run build      # type-checks, then writes the site to dist/
npm run preview    # serves dist/ at http://localhost:4173 to check it
```

`dist/` is a plain static site with no server code. Upload it to GitHub Pages, Netlify, Vercel, Cloudflare Pages or any web host.

### Other scripts

| Command | What it does |
| --- | --- |
| `npm run templates` | Rebuilds the learned layout templates from the 39 annotated real boards in `annotations/` (Pascal VOC XML) |
| `npm run elements` | Rebuilds the architectural elements library |
| `npm run xmlgt` | Rebuilds the detection benchmark's reference boxes |

---

## Project structure

```
src/
  App.tsx                 app state, undo/redo, autosave, routing between home and board
  components/             home page (Landing, HomeParts), board screen (Studio), panels, export
  lib/                    layout engine, text fitting, renderer/exporter, fonts and themes, i18n
  presets/                the 18 designer template layouts and their design kit
  template/               poster → template: rectify, OCR, pixel detector, AI layout model, fusion
  editor/                 free editor: canvas, layers, brushes, photo tools, PSD import
  elements/               architectural elements library
  ai/                     local and Gemini text writers
  dev/                    benchmark and QA helpers (dev mode only)
annotations/              39 annotated real student boards (Pascal VOC XML): layout templates + benchmark reference
docs/
  DEVELOPMENT.md          detailed technical notes (detection passes, benchmark, layout rules)
  screenshots/
```

**Tech:** React 18, TypeScript and Vite. In-browser ML uses onnxruntime-web, transformers.js, WebLLM and tesseract.js. Other libraries: ag-psd, jsPDF and Tabler icons. Fonts come from Google Fonts (OFL).

## Privacy

There is no backend. Images, projects and fonts stay in your browser's storage. The only network requests are:
- static fonts;
- one-time model downloads from Hugging Face or the WebLLM CDN;
- Gemini, if you choose to add your own key.

## License

[MIT](LICENSE). The models it downloads keep their own licences: Docling Heron and SlimSAM are Apache-2.0, and each Qwen 2.5 model has its licence on its model page.
