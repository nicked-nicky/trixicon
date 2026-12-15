"use strict";

const MIN_SIZE = 1;
const MAX_SIZE = 128;
const DEFAULT_SIZE = 16;
const DEFAULT_INK = "#171814";
const DARK_INK = "#f1eee4";
const THEME_KEY = "trixicon-theme";
const PNG_SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048];
const PNG_MIN = PNG_SIZES[0];
const PNG_MAX = PNG_SIZES[PNG_SIZES.length - 1];
const DEFAULT_PNG_SIZE = 512;
const SVG_VIEWBOX_SIZES = [16, 24, 32];
const DEFAULT_SVG_VIEWBOX = 16;
const HISTORY_LIMIT = 10;
const WHEEL_STEP = 50;

const els = {
  grid: document.querySelector("#grid"),
  matrixSize: document.querySelector("#matrixSize"),
  sizeDown: document.querySelector("#sizeDown"),
  sizeUp: document.querySelector("#sizeUp"),
  sizeLabel: document.querySelector("#sizeLabel"),
  thickness: document.querySelector("#thickness"),
  thicknessDown: document.querySelector("#thicknessDown"),
  thicknessUp: document.querySelector("#thicknessUp"),
  shapeButtons: [...document.querySelectorAll(".shape-option")],
  hint: document.querySelector("#hint"),
  fillCount: document.querySelector("#fillCount"),
  fillAll: document.querySelector("#fillAll"),
  clearAll: document.querySelector("#clearAll"),
  invert: document.querySelector("#invert"),
  mirrorH: document.querySelector("#mirrorH"),
  mirrorV: document.querySelector("#mirrorV"),
  rotateCCW: document.querySelector("#rotateCCW"),
  rotateCW: document.querySelector("#rotateCW"),
  undo: document.querySelector("#undo"),
  redo: document.querySelector("#redo"),
  ink: document.querySelector("#ink"),
  inkWell: document.querySelector(".color-well"),
  inkValue: document.querySelector("#inkValue"),
  exportButton: document.querySelector("#export"),
  exportLabel: document.querySelector("#exportLabel"),
  exportNote: document.querySelector("#exportNote"),
  svgOptions: document.querySelector("#svgOptions"),
  pngOptions: document.querySelector("#pngOptions"),
  viewboxButtons: [...document.querySelectorAll(".viewbox-option")],
  centerToggle: document.querySelector("#centerToggle"),
  pngSize: document.querySelector("#pngSize"),
  pngSizeDown: document.querySelector("#pngSizeDown"),
  pngSizeUp: document.querySelector("#pngSizeUp"),
  formatButtons: [...document.querySelectorAll(".format-option")],
  themeToggle: document.querySelector("#themeToggle"),
  themeColor: document.querySelector('meta[name="theme-color"]'),
  toast: document.querySelector("#toast"),
};

const HINT_HTML = els.hint.innerHTML;

const state = {
  size: DEFAULT_SIZE,
  cells: new Uint8Array(DEFAULT_SIZE * DEFAULT_SIZE),
  filled: 0,
  ink: DEFAULT_INK,
  format: "svg",
  svgViewBox: DEFAULT_SVG_VIEWBOX,
  svgCenter: true,
  pngSize: DEFAULT_PNG_SIZE,
  thickness: 1,
};

const undoStack = [];
const redoStack = [];

let cellEls = [];
let tabStopEl = null;
let anchor = null;
let anchorEl = null;
let previewEls = [];
let hoveredIndex = -1;
let isDrawing = false;
let drawValue = 1;
let lastPaintedIndex = -1;
let inkIsDefault = true;
let toastTimer = 0;
let activeShape = null;
let shapeFilled = false;
let shapeTool = null;
let shapeFillMode = false;
let shapeValue = 1;
let shapeStart = null;
let shapeBaseline = null;
let isShaping = false;

init();

function init() {
  bindEvents();
  applyTheme(getCurrentTheme());
  buildGrid();
  syncSvgControls();
  syncPngControls();
  setFormat("svg");
  updateReadout();
}

function bindEvents() {
  els.matrixSize.addEventListener("change", () => commitMatrixSize(false));

  els.matrixSize.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !event.shiftKey) return;

    event.preventDefault();
    commitMatrixSize(true);
  });

  els.sizeDown.addEventListener("click", (event) => stepSize(-1, event.shiftKey));
  els.sizeUp.addEventListener("click", (event) => stepSize(1, event.shiftKey));
  bindWheelStep(els.matrixSize, (delta, event) => stepSize(delta, event.shiftKey));

  els.thickness.addEventListener("change", () => {
    const raw = els.thickness.value.trim();
    const parsed = Number(raw);

    if (!raw || !Number.isFinite(parsed)) {
      els.thickness.value = String(state.thickness);
      return;
    }

    const nextThickness = Math.min(MAX_SIZE, Math.max(1, Math.round(parsed)));

    if (nextThickness !== parsed) {
      showToast(`Thickness is 1–${MAX_SIZE}`);
    }

    els.thickness.value = String(nextThickness);
    setThickness(nextThickness);
  });

  els.thicknessDown.addEventListener("click", () => stepThickness(-1));
  els.thicknessUp.addEventListener("click", () => stepThickness(1));
  bindWheelStep(els.thickness, stepThickness);

  for (const button of els.shapeButtons) {
    button.addEventListener("click", () => {
      const tool = button.dataset.shape;

      if (activeShape !== tool) {
        setActiveShape(tool, false);
      } else if (shapeFilled) {
        setActiveShape(tool, false);
      } else {
        setActiveShape(null, false);
      }
    });

    button.addEventListener("dblclick", () => {
      setActiveShape(button.dataset.shape, true);
    });
  }

  els.grid.addEventListener("click", (event) => {
    // Pointer presses are handled on pointerdown so that dragging can paint.
    // detail === 0 keeps keyboard and assistive-technology activation working.
    if (event.detail !== 0) return;

    const cell = event.target.closest(".cell");
    if (!cell || !els.grid.contains(cell)) return;

    const index = Number(cell.dataset.index);
    activateCell(index, event.shiftKey);
  });

  els.grid.addEventListener("pointerdown", onGridPointerDown);

  els.grid.addEventListener("pointermove", (event) => {
    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell) {
      hoveredIndex = -1;
      lastPaintedIndex = -1;
      clearPreview();
      return;
    }

    hoveredIndex = Number(cell.dataset.index);

    if (isShaping) {
      if (event.pointerType === "mouse" && event.buttons === 0) {
        endShapeDrag();
        return;
      }

      applyShapeTo(
        Math.floor(hoveredIndex / state.size),
        hoveredIndex % state.size,
        event.shiftKey,
      );
      return;
    }

    if (isDrawing) {
      if (event.pointerType === "mouse" && event.buttons === 0) {
        endDrag();
        return;
      }

      clearPreview();
      paintDragTo(hoveredIndex);
      return;
    }

    if (event.pointerType === "touch") return;

    if (event.shiftKey) {
      showPreview(hoveredIndex);
    } else {
      clearPreview();
    }
  });

  els.grid.addEventListener("pointerleave", () => {
    hoveredIndex = -1;
    lastPaintedIndex = -1;
    clearPreview();
  });

  els.grid.addEventListener("keydown", onGridKeyDown);

  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  window.addEventListener("pointerup", endShapeDrag);
  window.addEventListener("pointercancel", endShapeDrag);

  window.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();

      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }

      if (key === "y") {
        event.preventDefault();
        redo();
        return;
      }
    }

    if (event.key === "Shift") {
      if (isShaping && hoveredIndex >= 0) {
        applyShapeTo(
          Math.floor(hoveredIndex / state.size),
          hoveredIndex % state.size,
          true,
        );
      } else if (!isDrawing && !activeShape && hoveredIndex >= 0 && anchor) {
        showPreview(hoveredIndex);
      }
    }

    if (event.key === "Escape") {
      endDrag();
      endShapeDrag();
      clearAnchor();
      clearPreview();
    }
  });

  window.addEventListener("keyup", (event) => {
    if (event.key !== "Shift") return;

    if (isShaping && hoveredIndex >= 0) {
      applyShapeTo(
        Math.floor(hoveredIndex / state.size),
        hoveredIndex % state.size,
        false,
      );
    }

    clearPreview();
  });

  window.addEventListener("blur", () => {
    endDrag();
    endShapeDrag();
    clearPreview();
  });

  els.fillAll.addEventListener("click", () => {
    recordHistory();
    state.cells.fill(1);
    state.filled = state.cells.length;
    repaintAllCells();
    clearAnchor();
    clearPreview();
    updateReadout();
  });

  els.clearAll.addEventListener("click", () => {
    recordHistory();
    state.cells.fill(0);
    state.filled = 0;
    repaintAllCells();
    clearAnchor();
    clearPreview();
    updateReadout();
  });

  els.invert.addEventListener("click", () => {
    recordHistory();
    for (let i = 0; i < state.cells.length; i += 1) {
      state.cells[i] = state.cells[i] ? 0 : 1;
    }
    state.filled = state.cells.length - state.filled;
    repaintAllCells();
    clearAnchor();
    clearPreview();
    updateReadout();
  });

  els.mirrorH.addEventListener("click", () => mirrorMatrix("horizontal"));
  els.mirrorV.addEventListener("click", () => mirrorMatrix("vertical"));
  els.rotateCCW.addEventListener("click", () => rotateMatrix(-1));
  els.rotateCW.addEventListener("click", () => rotateMatrix(1));

  els.undo.addEventListener("click", undo);
  els.redo.addEventListener("click", redo);

  els.themeToggle.addEventListener("click", () => {
    applyTheme(getCurrentTheme() === "dark" ? "light" : "dark", true);
  });

  els.ink.addEventListener("input", (event) => {
    inkIsDefault = false;
    setInk(event.target.value);
    updateReadout();
  });

  for (const button of els.formatButtons) {
    button.addEventListener("click", () => {
      setFormat(button.dataset.format);
    });
  }

  for (const button of els.viewboxButtons) {
    button.addEventListener("click", () => {
      const next = Number(button.dataset.viewbox);
      if (!SVG_VIEWBOX_SIZES.includes(next)) return;

      state.svgViewBox = next;
      syncSvgControls();
      updateReadout();
    });
  }

  els.centerToggle.addEventListener("click", () => {
    state.svgCenter = !state.svgCenter;
    syncSvgControls();
    updateReadout();
  });

  els.pngSizeDown.addEventListener("click", () => stepPngSize(-1));
  els.pngSizeUp.addEventListener("click", () => stepPngSize(1));

  els.pngSize.addEventListener("change", () => {
    const raw = els.pngSize.value.trim();
    const parsed = Number(raw);

    if (!raw || !Number.isFinite(parsed)) {
      els.pngSize.value = String(state.pngSize);
      return;
    }

    const next = Math.min(PNG_MAX, Math.max(PNG_MIN, Math.round(parsed)));

    if (next !== parsed) {
      showToast(`PNG side size is ${PNG_MIN}–${PNG_MAX}`);
    }

    setPngSize(next);
  });

  els.exportButton.addEventListener("click", exportIcon);
}

function mirrorMatrix(axis) {
  if (state.filled === 0) return;

  recordHistory();

  const size = state.size;
  const source = state.cells;
  const next = new Uint8Array(source.length);

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const nextRow = axis === "vertical" ? size - 1 - row : row;
      const nextCol = axis === "horizontal" ? size - 1 - col : col;
      next[nextRow * size + nextCol] = source[row * size + col];
    }
  }

  state.cells = next;
  repaintAllCells();
  clearAnchor();
  clearPreview();
  updateReadout();
}

function rotateMatrix(direction) {
  if (state.filled === 0) return;

  recordHistory();

  const size = state.size;
  const source = state.cells;
  const next = new Uint8Array(source.length);

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const value = source[row * size + col];

      if (direction > 0) {
        next[col * size + (size - 1 - row)] = value;
      } else {
        next[(size - 1 - col) * size + row] = value;
      }
    }
  }

  state.cells = next;
  repaintAllCells();
  clearAnchor();
  clearPreview();
  updateReadout();
}

function buildGrid() {
  els.grid.replaceChildren();
  els.grid.style.setProperty("--n", String(state.size));
  els.grid.style.setProperty(
    "--grid-alpha",
    String(state.size >= 48 ? 0.08 : state.size >= 32 ? 0.1 : 0.14),
  );
  els.grid.setAttribute("aria-rowcount", String(state.size));
  els.grid.setAttribute("aria-colcount", String(state.size));

  const fragment = document.createDocumentFragment();
  const nextCellEls = [];

  for (let row = 0; row < state.size; row += 1) {
    const rowEl = document.createElement("div");
    rowEl.className = "grid-row";
    rowEl.setAttribute("role", "row");
    rowEl.setAttribute("aria-rowindex", String(row + 1));

    for (let col = 0; col < state.size; col += 1) {
      const index = row * state.size + col;
      const cell = document.createElement("button");
      const filled = state.cells[index] === 1;

      cell.type = "button";
      cell.className = filled ? "cell on" : "cell";
      cell.dataset.index = String(index);
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-colindex", String(col + 1));
      cell.setAttribute("aria-selected", String(filled));
      cell.setAttribute(
        "aria-label",
        `Row ${row + 1}, column ${col + 1}, ${filled ? "filled" : "empty"}`,
      );
      cell.tabIndex = index === 0 ? 0 : -1;

      rowEl.append(cell);
      nextCellEls.push(cell);
    }

    fragment.append(rowEl);
  }

  els.grid.append(fragment);
  cellEls = nextCellEls;
  tabStopEl = cellEls[0] ?? null;
  anchorEl = null;
  updateReadout();
}

function sizeBoundsForParity(size) {
  const odd = size % 2 === 1;
  return {
    min: odd ? 1 : 2,
    max: odd ? MAX_SIZE - (MAX_SIZE % 2 === 0 ? 1 : 0) : MAX_SIZE - (MAX_SIZE % 2 === 1 ? 1 : 0),
  };
}

function getDownscaleSpans(oldSize, newSize) {
  const starts = new Int32Array(newSize);
  const ends = new Int32Array(newSize);
  const lengths = new Uint16Array(newSize);

  for (let index = 0; index < newSize; index += 1) {
    const start = Math.ceil((index * oldSize) / newSize);
    const end = Math.ceil(((index + 1) * oldSize) / newSize);
    starts[index] = start;
    ends[index] = end;
    lengths[index] = end - start;
  }

  return { starts, ends, lengths };
}

function resampleScaled(cells, oldSize, newSize) {
  const nextCells = new Uint8Array(newSize * newSize);

  if (newSize >= oldSize) {
    for (let row = 0; row < newSize; row += 1) {
      const sourceRow = Math.min(
        oldSize - 1,
        Math.floor(((row + 0.5) * oldSize) / newSize),
      );

      for (let col = 0; col < newSize; col += 1) {
        const sourceCol = Math.min(
          oldSize - 1,
          Math.floor(((col + 0.5) * oldSize) / newSize),
        );
        nextCells[row * newSize + col] = cells[sourceRow * oldSize + sourceCol];
      }
    }

    return nextCells;
  }

  // Shrinking: a target cell is filled when any source cell in its footprint
  // is filled, so thin lines and diagonals survive the reduction.
  const spans = getDownscaleSpans(oldSize, newSize);

  for (let row = 0; row < newSize; row += 1) {
    const startRow = spans.starts[row];
    const endRow = spans.ends[row];

    for (let col = 0; col < newSize; col += 1) {
      const startCol = spans.starts[col];
      const endCol = spans.ends[col];
      let filled = 0;

      for (let sourceRow = startRow; sourceRow < endRow && filled === 0; sourceRow += 1) {
        for (let sourceCol = startCol; sourceCol < endCol; sourceCol += 1) {
          if (cells[sourceRow * oldSize + sourceCol] === 1) {
            filled = 1;
            break;
          }
        }
      }

      nextCells[row * newSize + col] = filled;
    }
  }

  return nextCells;
}

function sourceToTargetMap(oldSize, newSize, spans) {
  const map = new Int32Array(oldSize);

  for (let target = 0; target < newSize; target += 1) {
    for (let source = spans.starts[target]; source < spans.ends[target]; source += 1) {
      map[source] = target;
    }
  }

  return map;
}

function scaleWouldDistort(oldCells, oldSize, nextSize) {
  if (nextSize === oldSize) return false;

  let firstRowSpan = 0;
  let firstColSpan = 0;

  if (nextSize > oldSize) {
    // Upscaling: count how many target rows/columns each source row/column
    // expands into. Different counts mean unevenly duplicated rows/columns
    // (e.g. a 5x5 arrow at 7x7).
    const rowCounts = new Uint16Array(oldSize);
    const colCounts = new Uint16Array(oldSize);

    for (let row = 0; row < nextSize; row += 1) {
      const sourceRow = Math.min(
        oldSize - 1,
        Math.floor(((row + 0.5) * oldSize) / nextSize),
      );
      rowCounts[sourceRow] += 1;
    }

    for (let col = 0; col < nextSize; col += 1) {
      const sourceCol = Math.min(
        oldSize - 1,
        Math.floor(((col + 0.5) * oldSize) / nextSize),
      );
      colCounts[sourceCol] += 1;
    }

    for (let row = 0; row < oldSize; row += 1) {
      for (let col = 0; col < oldSize; col += 1) {
        if (oldCells[row * oldSize + col] !== 1) continue;

        const rowCount = rowCounts[row];
        const colCount = colCounts[col];

        if (firstRowSpan === 0) {
          firstRowSpan = rowCount;
          firstColSpan = colCount;
        } else if (rowCount !== firstRowSpan || colCount !== firstColSpan) {
          return true;
        }
      }
    }

    return false;
  }

  // Shrinking: compare the source footprint size of each target cell that
  // contains part of the drawing. Different footprints mean uneven merging.
  const spans = getDownscaleSpans(oldSize, nextSize);
  const rowTargets = sourceToTargetMap(oldSize, nextSize, spans);
  const colTargets = sourceToTargetMap(oldSize, nextSize, spans);

  for (let row = 0; row < oldSize; row += 1) {
    for (let col = 0; col < oldSize; col += 1) {
      if (oldCells[row * oldSize + col] !== 1) continue;

      const rowSpan = spans.lengths[rowTargets[row]];
      const colSpan = spans.lengths[colTargets[col]];

      if (firstRowSpan === 0) {
        firstRowSpan = rowSpan;
        firstColSpan = colSpan;
      } else if (rowSpan !== firstRowSpan || colSpan !== firstColSpan) {
        return true;
      }
    }
  }

  return false;
}

function skipDistortedStep(oldCells, oldSize, candidateSize, bounds) {
  // When the normal two-cell scale step would distort the drawing, keep
  // taking two-cell steps in the same direction automatically until it maps
  // cleanly or hits the bound.
  if (
    candidateSize === oldSize ||
    Math.abs(candidateSize - oldSize) !== 2
  ) {
    return candidateSize;
  }

  const direction = candidateSize > oldSize ? 1 : -1;
  let targetSize = candidateSize;

  while (scaleWouldDistort(oldCells, oldSize, targetSize)) {
    const nextSize = targetSize + direction * 2;
    if (nextSize < bounds.min || nextSize > bounds.max) break;
    targetSize = nextSize;
  }

  return targetSize;
}

function commitMatrixSize(scale) {
  const raw = els.matrixSize.value.trim();
  const parsed = Number(raw);

  if (!raw || !Number.isFinite(parsed)) {
    els.matrixSize.value = String(state.size);
    return;
  }

  let nextSize = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(parsed)));

  if (nextSize !== parsed) {
    showToast(`Side size is ${MIN_SIZE}–${MAX_SIZE}`);
  }

  if (scale && nextSize !== state.size) {
    const bounds = sizeBoundsForParity(state.size);
    const clamp = (value) => Math.min(bounds.max, Math.max(bounds.min, value));
    let targetSize = nextSize;

    // Scaling preserves the grid's even/odd parity.
    if (targetSize % 2 !== state.size % 2) {
      const direction = targetSize > state.size ? 1 : -1;
      targetSize = clamp(targetSize + direction);
      showToast(`Scaling keeps the side size ${state.size % 2 === 1 ? "odd" : "even"}`);
    }

    targetSize = skipDistortedStep(state.cells, state.size, targetSize, bounds);
    els.matrixSize.value = String(targetSize);
    resizeMatrix(targetSize, true);
    return;
  }

  els.matrixSize.value = String(nextSize);
  resizeMatrix(nextSize, scale);
}

function stepSize(delta, scale = false) {
  if (!scale) {
    const nextSize = Math.min(MAX_SIZE, Math.max(MIN_SIZE, state.size + delta));
    if (nextSize === state.size) return;

    els.matrixSize.value = String(nextSize);
    resizeMatrix(nextSize, false);
    return;
  }

  const bounds = sizeBoundsForParity(state.size);
  const clamp = (value) => Math.min(bounds.max, Math.max(bounds.min, value));
  let nextSize = clamp(state.size + delta * 2);

  if (nextSize === state.size) return;

  nextSize = skipDistortedStep(state.cells, state.size, nextSize, bounds);
  els.matrixSize.value = String(nextSize);
  resizeMatrix(nextSize, true);
}

function setThickness(value) {
  const nextThickness = Math.min(MAX_SIZE, Math.max(1, value));
  if (nextThickness === state.thickness) return;

  state.thickness = nextThickness;
  els.thickness.value = String(nextThickness);
  updateReadout();
}

function stepThickness(delta) {
  setThickness(state.thickness + delta);
}

function bindWheelStep(input, onStep) {
  let accumulated = 0;

  input.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();

      const delta =
        event.deltaMode === 1
          ? event.deltaY * 16
          : event.deltaMode === 2
            ? event.deltaY * 100
            : event.deltaY;

      accumulated += delta;
      if (Math.abs(accumulated) < WHEEL_STEP) return;

      const direction = accumulated < 0 ? 1 : -1;
      accumulated = 0;
      onStep(direction, event);
    },
    { passive: false },
  );

  input.addEventListener("pointerleave", () => {
    accumulated = 0;
  });
}

function setActiveShape(tool, filled = false) {
  activeShape = tool;
  shapeFilled = tool !== null && filled;

  for (const button of els.shapeButtons) {
    const active = button.dataset.shape === activeShape;
    button.classList.toggle("is-active", active && !shapeFilled);
    button.classList.toggle("is-filled", active && shapeFilled);
    button.setAttribute("aria-pressed", String(active));
  }

  if (activeShape) {
    const fill = shapeFilled ? "filled " : "";
    const square =
      activeShape === "rectangle" ? " Hold Shift for a square." : "";
    els.hint.textContent = `Drag to draw a ${fill}${activeShape}.${square}`;
  } else {
    els.hint.innerHTML = HINT_HTML;
  }
}

function beginShapeDrag(row, col, lockAspect) {
  clearAnchor();
  clearPreview();
  recordHistory();

  const startIndex = row * state.size + col;

  isShaping = true;
  shapeTool = activeShape;
  shapeFillMode = shapeFilled;
  shapeValue = state.cells[startIndex] ? 0 : 1;
  shapeBaseline = new Uint8Array(state.cells);
  shapeStart = { row, col };
  els.grid.classList.add("is-shaping");

  applyShapeTo(row, col, lockAspect);
}

function applyShapeTo(endRow, endCol, lockAspect = false) {
  if (!isShaping || !shapeStart || !shapeBaseline) return;

  const bounds = getShapeBounds(
    shapeStart.row,
    shapeStart.col,
    endRow,
    endCol,
    shapeTool,
    lockAspect,
  );
  const thickness = Math.max(1, state.thickness);

  for (let row = 0; row < state.size; row += 1) {
    for (let col = 0; col < state.size; col += 1) {
      const index = row * state.size + col;
      const inShape = isShapeCell(
        row,
        col,
        bounds,
        thickness,
        shapeTool,
        shapeFillMode,
      );
      const value = inShape ? shapeValue : shapeBaseline[index];

      if (state.cells[index] === value) continue;

      state.cells[index] = value;
      state.filled += value ? 1 : -1;
      syncCell(index);
    }
  }

  updateReadout();
}

function getShapeBounds(rowA, colA, rowB, colB, tool, lockAspect) {
  if (tool === "circle" || lockAspect) {
    const rowDirection = rowB < rowA ? -1 : 1;
    const colDirection = colB < colA ? -1 : 1;
    const rowRoom = rowDirection < 0 ? rowA + 1 : state.size - rowA;
    const colRoom = colDirection < 0 ? colA + 1 : state.size - colA;
    const side = Math.min(
      Math.max(Math.abs(rowB - rowA), Math.abs(colB - colA)) + 1,
      rowRoom,
      colRoom,
    );
    const row2 = rowA + rowDirection * (side - 1);
    const col2 = colA + colDirection * (side - 1);

    return {
      top: Math.min(rowA, row2),
      bottom: Math.max(rowA, row2),
      left: Math.min(colA, col2),
      right: Math.max(colA, col2),
    };
  }

  return {
    top: Math.min(rowA, rowB),
    bottom: Math.max(rowA, rowB),
    left: Math.min(colA, colB),
    right: Math.max(colA, colB),
  };
}

function isShapeCell(row, col, bounds, thickness, tool, filled) {
  if (
    row < bounds.top ||
    row > bounds.bottom ||
    col < bounds.left ||
    col > bounds.right
  ) {
    return false;
  }

  if (tool === "circle") {
    const radius = (bounds.right - bounds.left + 1) / 2;
    const centerX = bounds.left + radius;
    const centerY = bounds.top + radius;
    const dx = col + 0.5 - centerX;
    const dy = row + 0.5 - centerY;
    const inner = Math.max(0, radius - thickness);
    const distanceSquared = dx * dx + dy * dy;

    if (filled) return distanceSquared <= radius * radius;

    return (
      distanceSquared <= radius * radius && distanceSquared >= inner * inner
    );
  }

  if (filled) return true;

  return (
    row - bounds.top < thickness ||
    bounds.bottom - row < thickness ||
    col - bounds.left < thickness ||
    bounds.right - col < thickness
  );
}

function endShapeDrag() {
  if (!isShaping) return;

  isShaping = false;
  shapeTool = null;
  shapeFillMode = false;
  shapeStart = null;
  shapeBaseline = null;
  els.grid.classList.remove("is-shaping");
  updateReadout();
}

function resizeMatrix(nextSize, scale = false) {
  if (nextSize === state.size) return;

  endShapeDrag();
  recordHistory();

  const oldSize = state.size;
  const oldCells = state.cells;
  const nextCells = new Uint8Array(nextSize * nextSize);
  let filled = 0;

  if (scale) {
    // Nearest-neighbor resample so the drawing keeps its proportions.
    const resampled = resampleScaled(oldCells, oldSize, nextSize);
    nextCells.set(resampled);

    for (const value of resampled) {
      filled += value;
    }
  } else {
    const limit = Math.min(oldSize, nextSize);

    for (let row = 0; row < limit; row += 1) {
      for (let col = 0; col < limit; col += 1) {
        const value = oldCells[row * oldSize + col];
        nextCells[row * nextSize + col] = value;
        filled += value;
      }
    }
  }

  endDrag();
  clearAnchor();
  clearPreview();
  hoveredIndex = -1;
  lastPaintedIndex = -1;

  state.size = nextSize;
  state.cells = nextCells;
  state.filled = filled;

  buildGrid();
  updateReadout();
}

function cellFromPoint(clientX, clientY) {
  const element = document.elementFromPoint(clientX, clientY);
  const cell = element?.closest?.(".cell");
  return cell && els.grid.contains(cell) ? cell : null;
}

function onGridPointerDown(event) {
  if (!event.isPrimary) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;

  const cell = event.target.closest(".cell");
  if (!cell || !els.grid.contains(cell)) return;

  event.preventDefault();
  endDrag();
  endShapeDrag();

  const index = Number(cell.dataset.index);
  const row = Math.floor(index / state.size);
  const col = index % state.size;

  if (activeShape) {
    beginShapeDrag(row, col, event.shiftKey);
    return;
  }

  setRovingTabStop(index);
  cell.focus({ preventScroll: true });

  if (event.shiftKey && anchor) {
    activateCell(index, true);
    return;
  }

  recordHistory();

  const value = state.cells[index] ? 0 : 1;
  paintCell(index, value);
  setAnchor(row, col, value);
  clearPreview();
  updateReadout();

  isDrawing = true;
  drawValue = value;
  lastPaintedIndex = index;
  els.grid.classList.add("is-drawing");
}

function paintDragTo(index) {
  if (!isDrawing) return;

  const row = Math.floor(index / state.size);
  const col = index % state.size;

  if (lastPaintedIndex >= 0) {
    const lastRow = Math.floor(lastPaintedIndex / state.size);
    const lastCol = lastPaintedIndex % state.size;
    const line = lineCells(lastRow, lastCol, row, col);

    for (const [lineRow, lineCol] of line) {
      paintCell(lineRow * state.size + lineCol, drawValue);
    }
  } else {
    paintCell(index, drawValue);
  }

  setAnchor(row, col, drawValue);
  lastPaintedIndex = index;
  updateReadout();
}

function endDrag() {
  if (!isDrawing) return;

  isDrawing = false;
  lastPaintedIndex = -1;
  els.grid.classList.remove("is-drawing");
  updateReadout();
}

function snapshotState() {
  return {
    size: state.size,
    cells: new Uint8Array(state.cells),
  };
}

function recordHistory() {
  undoStack.push(snapshotState());

  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

function undo() {
  if (undoStack.length === 0) return;

  endDrag();
  endShapeDrag();
  redoStack.push(snapshotState());
  if (redoStack.length > HISTORY_LIMIT) redoStack.shift();

  restoreSnapshot(undoStack.pop());
}

function redo() {
  if (redoStack.length === 0) return;

  endDrag();
  endShapeDrag();
  undoStack.push(snapshotState());
  if (undoStack.length > HISTORY_LIMIT) undoStack.shift();

  restoreSnapshot(redoStack.pop());
}

function restoreSnapshot(snapshot) {
  clearAnchor();
  clearPreview();
  hoveredIndex = -1;
  lastPaintedIndex = -1;

  const sizeChanged = snapshot.size !== state.size;
  state.size = snapshot.size;
  state.cells = new Uint8Array(snapshot.cells);
  state.filled = 0;

  for (const value of state.cells) {
    state.filled += value;
  }

  if (sizeChanged) {
    els.matrixSize.value = String(state.size);
    buildGrid();
  } else {
    repaintAllCells();
    updateReadout();
  }
}

function updateHistoryButtons() {
  els.undo.disabled = undoStack.length === 0;
  els.redo.disabled = redoStack.length === 0;
}

function activateCell(index, useShift) {
  const row = Math.floor(index / state.size);
  const col = index % state.size;

  recordHistory();
  setRovingTabStop(index);

  if (useShift && anchor) {
    const brush = anchor.value;
    const line = lineCells(anchor.row, anchor.col, row, col);

    for (const [lineRow, lineCol] of line) {
      paintCell(lineRow * state.size + lineCol, brush);
    }

    setAnchor(row, col, brush);
  } else {
    const value = state.cells[index] ? 0 : 1;
    paintCell(index, value);
    setAnchor(row, col, value);
  }

  clearPreview();
  updateReadout();
}

function paintCell(index, value) {
  if (state.cells[index] === value) return;

  state.cells[index] = value;
  state.filled += value ? 1 : -1;
  syncCell(index);
}

function syncCell(index) {
  const cell = cellEls[index];
  if (!cell) return;

  const filled = state.cells[index] === 1;
  const row = Math.floor(index / state.size);
  const col = index % state.size;

  cell.classList.toggle("on", filled);
  cell.setAttribute("aria-selected", String(filled));
  cell.setAttribute(
    "aria-label",
    `Row ${row + 1}, column ${col + 1}, ${filled ? "filled" : "empty"}`,
  );
}

function repaintAllCells() {
  for (let i = 0; i < cellEls.length; i += 1) {
    syncCell(i);
  }
}

function setAnchor(row, col, value) {
  if (anchorEl) anchorEl.classList.remove("is-anchor");

  anchor = { row, col, value };
  anchorEl = cellEls[row * state.size + col] ?? null;

  if (anchorEl) anchorEl.classList.add("is-anchor");
}

function clearAnchor() {
  if (anchorEl) anchorEl.classList.remove("is-anchor");
  anchor = null;
  anchorEl = null;
}

function setRovingTabStop(index) {
  const cell = cellEls[index];
  if (!cell) return;

  if (tabStopEl && tabStopEl !== cell) tabStopEl.tabIndex = -1;
  tabStopEl = cell;
  tabStopEl.tabIndex = 0;
}

function setInk(value) {
  state.ink = value;
  els.grid.style.setProperty("--pixel", value);
  els.inkWell.style.setProperty("--pixel", value);
  els.inkWell.style.setProperty("--ink-contrast", getInkContrast(value));
  els.ink.value = value;
  els.inkValue.textContent = value.toUpperCase();
}

function getInkContrast(value) {
  const hex = value.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];

  return luminance > 0.179 ? "#171814" : "#ffffff";
}

function getCurrentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme, persist = false) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";

  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch {
      // Storage can be unavailable; the theme still applies for this visit.
    }
  }

  const toggleLabel = dark ? "Switch to light theme" : "Switch to dark theme";
  els.themeToggle.setAttribute("aria-label", toggleLabel);
  els.themeToggle.title = toggleLabel;

  if (els.themeColor) {
    els.themeColor.content = dark ? "#141411" : "#e7e3d9";
  }

  if (inkIsDefault) {
    setInk(dark ? DARK_INK : DEFAULT_INK);
  }
}

function setFormat(format) {
  state.format = format;

  for (const button of els.formatButtons) {
    const active = button.dataset.format === format;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  els.svgOptions.hidden = format !== "svg";
  els.pngOptions.hidden = format !== "png";
  updateReadout();
}

function syncSvgControls() {
  for (const button of els.viewboxButtons) {
    const active = Number(button.dataset.viewbox) === state.svgViewBox;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  els.centerToggle.classList.toggle("is-active", state.svgCenter);
  els.centerToggle.setAttribute("aria-pressed", String(state.svgCenter));
}

function syncPngControls() {
  els.pngSize.value = String(state.pngSize);
}

function setPngSize(value) {
  state.pngSize = value;
  syncPngControls();
  updateReadout();
}

function stepPngSize(direction) {
  const next =
    direction > 0
      ? PNG_SIZES.find((value) => value > state.pngSize)
      : [...PNG_SIZES].reverse().find((value) => value < state.pngSize);

  if (next === undefined) return;
  setPngSize(next);
}

function updateReadout() {
  const total = state.cells.length;

  els.sizeLabel.textContent = `${state.size} × ${state.size}`;
  els.sizeDown.disabled = state.size <= MIN_SIZE;
  els.sizeUp.disabled = state.size >= MAX_SIZE;
  els.thicknessDown.disabled = state.thickness <= 1;
  els.thicknessUp.disabled = state.thickness >= MAX_SIZE;
  els.fillCount.textContent = `${state.filled} / ${total} filled`;
  els.clearAll.disabled = state.filled === 0;
  els.fillAll.disabled = state.filled === total;
  els.mirrorH.disabled = state.filled === 0;
  els.mirrorV.disabled = state.filled === 0;
  els.rotateCCW.disabled = state.filled === 0;
  els.rotateCW.disabled = state.filled === 0;
  els.exportButton.disabled = state.filled === 0;
  els.exportLabel.textContent = `Export ${state.format.toUpperCase()}`;
  els.pngSizeDown.disabled = !PNG_SIZES.some((value) => value < state.pngSize);
  els.pngSizeUp.disabled = !PNG_SIZES.some((value) => value > state.pngSize);
  updateHistoryButtons();

  if (state.format === "svg") {
    els.exportNote.textContent = "";
  } else {
    els.exportNote.textContent = `${state.pngSize} × ${state.pngSize} px PNG with a transparent background.`;
  }
}

function showPreview(targetIndex) {
  clearPreview();
  if (!anchor || targetIndex < 0) return;

  const targetRow = Math.floor(targetIndex / state.size);
  const targetCol = targetIndex % state.size;
  const line = lineCells(anchor.row, anchor.col, targetRow, targetCol);

  for (const [row, col] of line) {
    const cell = cellEls[row * state.size + col];
    if (!cell) continue;
    cell.classList.add("is-preview");
    previewEls.push(cell);
  }
}

function clearPreview() {
  for (const cell of previewEls) {
    cell.classList.remove("is-preview");
  }
  previewEls = [];
}

function onGridKeyDown(event) {
  const cell = event.target.closest(".cell");
  if (!cell) return;

  const index = Number(cell.dataset.index);
  const row = Math.floor(index / state.size);
  const col = index % state.size;

  if ((event.key === " " || event.key === "Enter") && event.shiftKey) {
    event.preventDefault();
    activateCell(index, true);
    return;
  }

  let nextRow = row;
  let nextCol = col;

  switch (event.key) {
    case "ArrowUp":
      nextRow = Math.max(0, row - 1);
      break;
    case "ArrowDown":
      nextRow = Math.min(state.size - 1, row + 1);
      break;
    case "ArrowLeft":
      nextCol = Math.max(0, col - 1);
      break;
    case "ArrowRight":
      nextCol = Math.min(state.size - 1, col + 1);
      break;
    case "Home":
      nextCol = 0;
      break;
    case "End":
      nextCol = state.size - 1;
      break;
    default:
      return;
  }

  event.preventDefault();
  const nextIndex = nextRow * state.size + nextCol;
  setRovingTabStop(nextIndex);
  cellEls[nextIndex]?.focus();
  hoveredIndex = nextIndex;

  if (event.shiftKey && anchor) {
    showPreview(nextIndex);
  } else {
    clearPreview();
  }
}

function lineCells(rowA, colA, rowB, colB) {
  const cells = [];
  let row = rowA;
  let col = colA;
  const deltaCol = Math.abs(colB - colA);
  const deltaRow = -Math.abs(rowB - rowA);
  const stepCol = colA < colB ? 1 : -1;
  const stepRow = rowA < rowB ? 1 : -1;
  let error = deltaCol + deltaRow;

  while (true) {
    cells.push([row, col]);

    if (row === rowB && col === colB) break;

    const doubled = 2 * error;
    if (doubled >= deltaRow) {
      error += deltaRow;
      col += stepCol;
    }
    if (doubled <= deltaCol) {
      error += deltaCol;
      row += stepRow;
    }
  }

  return cells;
}

function svgNumber(value) {
  return String(Number(value.toFixed(4)));
}

function createSvgMarkup() {
  const pathData = buildMergedPathData(state.cells, state.size);
  if (!pathData) return "";

  const viewBox = state.svgViewBox;
  const scale = Math.min(1, viewBox / state.size);
  const matrixSize = state.size * scale;
  const offset = state.svgCenter ? (viewBox - matrixSize) / 2 : 0;
  const transforms = [];

  if (offset !== 0) {
    transforms.push(`translate(${svgNumber(offset)} ${svgNumber(offset)})`);
  }
  if (scale !== 1) {
    transforms.push(`scale(${svgNumber(scale)})`);
  }

  const transform = transforms.length > 0 ? ` transform="${transforms.join(" ")}"` : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBox} ${viewBox}" width="${viewBox}" height="${viewBox}" shape-rendering="crispEdges" role="img" aria-label="Trixicon ${state.size} by ${state.size} icon">`,
    `<title>Trixicon ${state.size} × ${state.size} icon</title>`,
    `<path d="${pathData}" fill="${state.ink}" fill-rule="evenodd"${transform}/>`,
    "</svg>",
  ].join("");
}

function buildMergedPathData(cells, size) {
  const stride = size + 1;
  const edges = [];
  const edgesByStart = new Map();

  const isOn = (row, col) =>
    row >= 0 &&
    row < size &&
    col >= 0 &&
    col < size &&
    cells[row * size + col] === 1;

  const addEdge = (x1, y1, x2, y2, direction) => {
    const edge = { x1, y1, x2, y2, direction, used: false };
    const key = y1 * stride + x1;
    let startingEdges = edgesByStart.get(key);

    if (!startingEdges) {
      startingEdges = [];
      edgesByStart.set(key, startingEdges);
    }

    startingEdges.push(edge);
    edges.push(edge);
  };

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (!isOn(row, col)) continue;

      if (!isOn(row - 1, col)) addEdge(col, row, col + 1, row, 0);
      if (!isOn(row, col + 1)) addEdge(col + 1, row, col + 1, row + 1, 1);
      if (!isOn(row + 1, col)) addEdge(col + 1, row + 1, col, row + 1, 2);
      if (!isOn(row, col - 1)) addEdge(col, row + 1, col, row, 3);
    }
  }

  const pickNextEdge = (startingEdges, incomingDirection) => {
    if (!startingEdges) return null;

    let best = null;
    let bestRank = 99;

    for (const edge of startingEdges) {
      if (edge.used) continue;

      const turn = (edge.direction - incomingDirection + 4) % 4;
      const rank = turn === 1 ? 0 : turn === 0 ? 1 : turn === 3 ? 2 : 3;

      if (rank < bestRank) {
        best = edge;
        bestRank = rank;
      }
    }

    return best;
  };

  const loops = [];

  for (const firstEdge of edges) {
    if (firstEdge.used) continue;

    const points = [{ x: firstEdge.x1, y: firstEdge.y1 }];
    let edge = firstEdge;
    let closed = false;

    while (edge && !edge.used) {
      edge.used = true;
      points.push({ x: edge.x2, y: edge.y2 });

      if (edge.x2 === firstEdge.x1 && edge.y2 === firstEdge.y1) {
        closed = true;
        break;
      }

      edge = pickNextEdge(edgesByStart.get(edge.y2 * stride + edge.x2), edge.direction);
    }

    if (closed && points.length >= 4) loops.push(points);
  }

  return loops.map(loopToPath).filter(Boolean).join("");
}

function loopToPath(points) {
  const vertices = points.slice(0, -1);
  const simplified = [];
  const length = vertices.length;

  for (let i = 0; i < length; i += 1) {
    const prev = vertices[(i - 1 + length) % length];
    const current = vertices[i];
    const next = vertices[(i + 1) % length];

    const horizontal = prev.y === current.y && current.y === next.y;
    const vertical = prev.x === current.x && current.x === next.x;

    if (!horizontal && !vertical) simplified.push(current);
  }

  if (simplified.length < 3) return "";

  let path = `M${simplified[0].x} ${simplified[0].y}`;
  let previous = simplified[0];

  for (let i = 1; i < simplified.length; i += 1) {
    path += pathSegment(previous, simplified[i]);
    previous = simplified[i];
  }

  return `${path}Z`;
}

function pathSegment(from, to) {
  if (from.y === to.y) return `H${to.x}`;
  if (from.x === to.x) return `V${to.y}`;
  return `L${to.x} ${to.y}`;
}

function exportIcon() {
  if (state.filled === 0) return;

  const baseName = `trixicon-${state.size}x${state.size}`;

  if (state.format === "svg") {
    const svg = createSvgMarkup();
    if (!svg) return;

    downloadBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${baseName}.svg`);
    showToast("SVG exported — shapes merged");
    return;
  }

  const dimension = state.pngSize;
  const gridCanvas = document.createElement("canvas");
  gridCanvas.width = state.size;
  gridCanvas.height = state.size;

  const gridContext = gridCanvas.getContext("2d");
  if (!gridContext) {
    showToast("PNG export is not available");
    return;
  }

  gridContext.fillStyle = state.ink;

  for (let row = 0; row < state.size; row += 1) {
    for (let col = 0; col < state.size; col += 1) {
      if (state.cells[row * state.size + col] !== 1) continue;
      gridContext.fillRect(col, row, 1, 1);
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = dimension;
  canvas.height = dimension;

  const context = canvas.getContext("2d");
  if (!context) {
    showToast("PNG export is not available");
    return;
  }

  context.imageSmoothingEnabled = false;
  context.drawImage(gridCanvas, 0, 0, dimension, dimension);

  canvas.toBlob((blob) => {
    if (!blob) {
      showToast("Could not create the PNG");
      return;
    }

    downloadBlob(blob, `${baseName}.png`);
    showToast(`PNG exported — ${dimension} × ${dimension}px`);
  }, "image/png");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");

  toastTimer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 2200);
}

