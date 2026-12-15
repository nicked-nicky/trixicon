# Trixicon

A tiny, dependency-free matrix icon editor. Draw crisp little icons on a square grid and export them as clean SVG or transparent PNG files.

## Features

- Custom square side size from 1 × 1 to 128 × 128; hold Shift while stepping (or Shift+Enter in the size field) to scale the drawing, keeping the side size's even/odd parity and repeating the automatic double step in either direction until the scale no longer distorts the drawing
- Click to toggle a cell, drag to paint or erase, and Shift-click for straight or diagonal lines
- Drag-drawn rectangle and circle shapes with adjustable thickness, filled mode, and Shift-locked squares
- Fill all, clear all, and invert actions
- Undo and redo with 10 steps, plus `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z`
- Single ink color with a live picker
- Light and dark themes that follow your system and remember your choice
- SVG export with adjacent cells merged into one simplified path
- Transparent PNG export at a chosen side size up to 2048 × 2048 px
- Keyboard navigation and accessible controls

## Run locally

There is no build step. Open `index.html` directly in a browser, or serve the folder:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml` and publishes the site to GitHub Pages.

## Export notes

- **SVG:** traces the filled region into merged, simplified subpaths. Choose a 16, 24, or 32 unit viewBox and optionally center the matrix inside it. The exported width and height match the viewBox. Matrices larger than the viewBox are scaled down to fit.
- **PNG:** renders at the chosen side size with a transparent background. The step buttons snap through 16, 32, 64, 128, 256, 512, 1024, and 2048 px.
