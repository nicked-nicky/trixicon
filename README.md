# Trixicon

A tiny, dependency-free icon editor. Draw on a square matrix, draw fast lines with Shift-click, and export clean SVG or transparent PNG files.

## Features

- Seven square matrix sizes from 8 × 8 to 64 × 64.
- Click a cell to fill or clear it.
- Drag across cells to paint or erase a continuous stroke.
- Click one cell, then Shift-click another to draw a straight or diagonal line.
- Fill all, clear all, and invert actions.
- Undo and redo with 10 steps of history, plus Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z shortcuts.
- Single ink color with a live color picker.
- Light and dark themes with a header toggle; the default ink adapts to stay visible.
- SVG export merges adjacent cells into one simplified path with joined outlines.
- PNG export produces a crisp, transparent image up to 1024 × 1024 px.
- Arrow-key navigation and keyboard toggling for accessible editing.

## Run it

There is no build step. Open `index.html` directly in a browser, or serve the folder with any static file server.

## Export notes

The SVG exporter traces the outside of the filled region rather than emitting one rectangle per cell. Adjacent cells become one continuous polygon, redundant points are removed, and separate shapes are included as subpaths in a single path element. PNG files keep a transparent background.
