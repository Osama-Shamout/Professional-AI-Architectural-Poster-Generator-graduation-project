# Professional AI Architectural Poster Generator

An intelligent Streamlit web application designed for architects, designers, and students to synthesize architectural diagrams, plans, elevations, and 3D renderings into print-ready A1 posters powered by generative AI.

---

## 🌟 Key Features

* **Dataset-Driven Layout Generation**: Parses architectural XML annotation data to infer optimal multi-panel grid layouts and visual hierarchies.
* **AI Content Generation**: Integrates Google Gemini API to automatically draft architectural titles, design concepts, project descriptions, and metadata.
* **Advanced Visual Controls**: Real-time image cropping, golden ratio/rule-of-thirds presets, interactive scaling, horizontal/vertical flipping, and precision spatial placement.
* **Smart Color Palette Extraction**: K-Means clustering extracts dominant theme colors directly from uploaded drawings (elevations and section lines) to establish cohesive visual palettes.
* **Typography & Styling Engine**: Customizable typography controls including font-family selection, font weights, text outlines, dropshadows, and custom section sizing factors.

---

## 📁 Repository Structure

```text
.
├── annotations/           # Sample XML annotation datasets for layout parsing
│   ├── 0b8f07bfe6e25304e3c3a29c6df089b4.xml
│   └── ...
├── app.py                 # Core Streamlit application entry point
├── requirements.txt       # Python package dependencies
├── .gitignore             # Standard git ignore definitions
└── README.md              # Project documentation