import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { getStroke } from 'perfect-freehand';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowUpRight,
  IconBrush,
  IconChevronDown,
  IconCircle,
  IconEraser,
  IconGridDots,
  IconLine,
  IconPencil,
  IconSquare,
  IconTrash,
} from '@tabler/icons-react';
import { NoteSketch } from '../types/note';

type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse';
type SketchTool = 'pen' | ShapeKind | 'eraser';

interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

interface FreehandElement {
  kind: 'freehand';
  points: StrokePoint[];
  tool: 'pen' | 'eraser';
  size: number;
  color: string;
}

interface ShapeElement {
  kind: ShapeKind;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  size: number;
  color: string;
  constrain?: boolean;
}

type SketchElement = FreehandElement | ShapeElement;

export interface SketchCanvasHandle {
  hasStrokes: () => boolean;
  exportSketch: () => NoteSketch | null;
}

interface SketchCanvasProps {
  onInsertSketch: (sketch: NoteSketch) => void;
  onCancel?: () => void;
  compact?: boolean;
}

interface ColorSwatch {
  id: string;
  label: string;
  hex: string;
  lightBorder?: boolean;
}

const COLOR_PALETTES: Array<{ group: string; swatches: ColorSwatch[] }> = [
  {
    group: 'Ink & Neutrals',
    swatches: [
      { id: 'charcoal', label: 'Charcoal ink', hex: '#1C1917' },
      { id: 'slate', label: 'Slate gray', hex: '#334155' },
      { id: 'sepia', label: 'Warm sepia', hex: '#6B5B4D' },
      { id: 'paper-white', label: 'Paper white', hex: '#FAF9F6', lightBorder: true },
    ],
  },
  {
    group: 'Editorial Accents',
    swatches: [
      { id: 'terracotta', label: 'Terracotta', hex: '#B4533C' },
      { id: 'forest', label: 'Forest green', hex: '#2F5D4A' },
      { id: 'indigo', label: 'Muted indigo', hex: '#3B4D7A' },
      { id: 'amber', label: 'Warm amber', hex: '#B47B2B' },
    ],
  },
];

type StrokeWidthId = 'thin' | 'medium' | 'bold';

const STROKE_WIDTH_OPTIONS: Array<{
  id: StrokeWidthId;
  label: string;
  size: number;
  dotClass: string;
}> = [
  { id: 'thin', label: 'Thin stroke', size: 3.0, dotClass: 'w-1.5 h-1.5' },
  { id: 'medium', label: 'Medium stroke', size: 5.4, dotClass: 'w-2.5 h-2.5' },
  { id: 'bold', label: 'Bold stroke', size: 8.6, dotClass: 'w-3.5 h-3.5' },
];

const STROKE_WIDTH_PX: Record<StrokeWidthId, number> = {
  thin: 3.0,
  medium: 5.4,
  bold: 8.6,
};

const TOOL_OPTIONS: Array<{
  id: SketchTool;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; stroke?: number }>;
}> = [
  {
    id: 'pen',
    label: 'Freehand pen',
    title: 'Freehand pen',
    icon: IconPencil,
  },
  {
    id: 'line',
    label: 'Line',
    title: 'Straight line (hold Shift to snap 45°)',
    icon: IconLine,
  },
  {
    id: 'arrow',
    label: 'Arrow',
    title: 'Arrow (hold Shift to snap 45°)',
    icon: IconArrowUpRight,
  },
  {
    id: 'rect',
    label: 'Rectangle',
    title: 'Rectangle (hold Shift for square)',
    icon: IconSquare,
  },
  {
    id: 'ellipse',
    label: 'Circle or ellipse',
    title: 'Ellipse (hold Shift for circle)',
    icon: IconCircle,
  },
  {
    id: 'eraser',
    label: 'Eraser',
    title: 'Eraser',
    icon: IconEraser,
  },
];

function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function isLightHex(hex: string): boolean {
  const norm = normalizeHexColor(hex);
  if (!norm) return false;
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.82;
}

function createSketchId(): string {
  return `sk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function detectIsIPad(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectHasTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function getSvgPathFromStroke(stroke: number[][]): Path2D {
  const path = new Path2D();
  if (!stroke.length) return path;

  const d: (string | number)[] = [];
  const [first, ...rest] = stroke;
  d.push('M', first[0], first[1], 'Q');

  for (let i = 0; i < rest.length; i += 1) {
    const p0 = i === 0 ? first : rest[i - 1];
    const p1 = rest[i];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    d.push(p0[0], p0[1], mx, my);
  }
  d.push('Z');
  return new Path2D(d.join(' '));
}

function resolveShapeEndpoints(el: ShapeElement): { x2: number; y2: number } {
  const dx = el.endX - el.startX;
  const dy = el.endY - el.startY;
  if (!el.constrain) {
    return { x2: el.endX, y2: el.endY };
  }

  if (el.kind === 'rect' || el.kind === 'ellipse') {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x2: el.startX + (dx < 0 ? -side : side),
      y2: el.startY + (dy < 0 ? -side : side),
    };
  }

  // Snap lines & arrows to 45° increments when holding Shift
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x2: el.endX, y2: el.endY };
  const angle = Math.atan2(dy, dx);
  const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
  return {
    x2: el.startX + Math.cos(snapped) * dist,
    y2: el.startY + Math.sin(snapped) * dist,
  };
}

function renderShapeToContext(ctx: CanvasRenderingContext2D, el: ShapeElement) {
  const { x2, y2 } = resolveShapeEndpoints(el);
  const lineWidth = Math.max(1.8, el.size * 0.7);

  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = el.color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(el.startX, el.startY);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }

  if (el.kind === 'arrow') {
    const dx = x2 - el.startX;
    const dy = y2 - el.startY;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;

    const angle = Math.atan2(dy, dx);
    const headLen = Math.min(Math.max(11, lineWidth * 4.2), Math.max(8, dist * 0.48));
    const headAngle = Math.PI / 6.5;

    ctx.beginPath();
    ctx.moveTo(el.startX, el.startY);
    ctx.lineTo(x2, y2);
    ctx.moveTo(
      x2 - headLen * Math.cos(angle - headAngle),
      y2 - headLen * Math.sin(angle - headAngle)
    );
    ctx.lineTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + headAngle),
      y2 - headLen * Math.sin(angle + headAngle)
    );
    ctx.stroke();
    return;
  }

  if (el.kind === 'rect') {
    const x = Math.min(el.startX, x2);
    const y = Math.min(el.startY, y2);
    const w = Math.abs(x2 - el.startX);
    const h = Math.abs(y2 - el.startY);
    if (w < 0.5 && h < 0.5) return;

    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.stroke();
    return;
  }

  if (el.kind === 'ellipse') {
    const cx = (el.startX + x2) / 2;
    const cy = (el.startY + y2) / 2;
    const rx = Math.abs(x2 - el.startX) / 2;
    const ry = Math.abs(y2 - el.startY) / 2;
    if (rx < 0.5 && ry < 0.5) return;

    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function renderElementsToContext(
  ctx: CanvasRenderingContext2D,
  elements: SketchElement[],
  width: number,
  height: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);

  for (const el of elements) {
    if (el.kind === 'freehand') {
      if (el.points.length === 0) continue;

      const inputPoints = el.points.map((p) => [p.x, p.y, p.pressure]);
      const outline = getStroke(inputPoints, {
        size: el.tool === 'eraser' ? el.size * 5 : el.size,
        thinning: el.tool === 'eraser' ? 0 : 0.55,
        smoothing: 0.55,
        streamline: 0.5,
        simulatePressure: el.points.every((p) => p.pressure === 0.5),
      });

      if (!outline.length) continue;
      const path = getSvgPathFromStroke(outline);

      if (el.tool === 'eraser') {
        // True alpha erasure so transparent sketches never leave opaque smudges on paper cards
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0, 0, 0, 1)';
        ctx.fill(path);
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = el.color;
        ctx.fill(path);
      }
    } else {
      renderShapeToContext(ctx, el);
    }
  }

  ctx.restore();
}

export const SketchCanvas = forwardRef<SketchCanvasHandle, SketchCanvasProps>(
  function SketchCanvas({ onInsertSketch, onCancel, compact = false }, ref) {
    const isIPad = useMemo(() => detectIsIPad(), []);
    const hasTouch = useMemo(() => detectHasTouch(), []);

    const [tool, setTool] = useState<SketchTool>('pen');
    const [strokeWidth, setStrokeWidth] = useState<StrokeWidthId>('thin');
    const [penColor, setPenColor] = useState<string>('#1C1917');
    const [hexInput, setHexInput] = useState<string>('#1C1917');
    const [colorMenuOpen, setColorMenuOpen] = useState(false);
    const [mobileToolMenuOpen, setMobileToolMenuOpen] = useState(false);
    const [mobileStrokeMenuOpen, setMobileStrokeMenuOpen] = useState(false);
    const mobileToolRef = useRef<HTMLDivElement | null>(null);
    const mobileStrokeRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (!mobileToolMenuOpen && !mobileStrokeMenuOpen) return;
      const handlePointerDown = (e: PointerEvent) => {
        if (mobileToolMenuOpen && mobileToolRef.current && !mobileToolRef.current.contains(e.target as Node)) {
          setMobileToolMenuOpen(false);
        }
        if (mobileStrokeMenuOpen && mobileStrokeRef.current && !mobileStrokeRef.current.contains(e.target as Node)) {
          setMobileStrokeMenuOpen(false);
        }
      };
      document.addEventListener('pointerdown', handlePointerDown);
      return () => document.removeEventListener('pointerdown', handlePointerDown);
    }, [mobileToolMenuOpen, mobileStrokeMenuOpen]);
    const [colorMenuPos, setColorMenuPos] = useState<{
      top: number;
      left: number;
    } | null>(null);

    const [showDotGrid, setShowDotGrid] = useState(true);
    const [penOnly, setPenOnly] = useState<boolean>(isIPad);

    const [elements, setElements] = useState<SketchElement[]>([]);
    const [redoStack, setRedoStack] = useState<SketchElement[]>([]);
    const [activeElement, setActiveElement] = useState<SketchElement | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const colorBtnRef = useRef<HTMLButtonElement | null>(null);
    const colorPopoverRef = useRef<HTMLDivElement | null>(null);
    const activePointerIdRef = useRef<number | null>(null);
    const canvasDimsRef = useRef<{ width: number; height: number }>({
      width: 640,
      height: 300,
    });

    const canvasHeight = compact ? 240 : 300;
    const numericSize = STROKE_WIDTH_PX[strokeWidth];

    const selectColor = useCallback((hex: string, closePopover = false) => {
      const normalized = normalizeHexColor(hex);
      if (!normalized) return;
      setPenColor(normalized);
      setHexInput(normalized);
      setTool((prev) => (prev === 'eraser' ? 'pen' : prev));
      if (closePopover) {
        setColorMenuOpen(false);
      }
    }, []);

    // Anchor floating color picker popover cleanly in viewport (never clipped by overflow-x-auto toolbar)
    const updateColorMenuPosition = useCallback(() => {
      const btn = colorBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const popoverWidth = 260;
      const popoverEstHeight = 252;
      const pad = 12;

      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < popoverEstHeight + pad && rect.top > popoverEstHeight;
      const top = openUpward
        ? Math.max(pad, rect.top - popoverEstHeight - 8)
        : Math.min(window.innerHeight - popoverEstHeight - pad, rect.bottom + 8);

      const centeredLeft = rect.left + rect.width / 2 - popoverWidth / 2;
      const left = Math.max(
        pad,
        Math.min(centeredLeft, window.innerWidth - popoverWidth - pad)
      );

      setColorMenuPos({ top, left });
    }, []);

    useEffect(() => {
      if (!colorMenuOpen) return;
      updateColorMenuPosition();

      const handlePointerDown = (e: PointerEvent) => {
        const target = e.target as Node | null;
        if (
          colorBtnRef.current?.contains(target) ||
          colorPopoverRef.current?.contains(target)
        ) {
          return;
        }
        setColorMenuOpen(false);
      };

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setColorMenuOpen(false);
          colorBtnRef.current?.focus();
        }
      };

      const handleReposition = () => updateColorMenuPosition();

      document.addEventListener('pointerdown', handlePointerDown);
      window.addEventListener('keydown', handleKeyDown, true);
      window.addEventListener('resize', handleReposition);
      window.addEventListener('scroll', handleReposition, true);

      return () => {
        document.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('keydown', handleKeyDown, true);
        window.removeEventListener('resize', handleReposition);
        window.removeEventListener('scroll', handleReposition, true);
      };
    }, [colorMenuOpen, updateColorMenuPosition]);

    // Resize canvas crisply for HiDPI displays (Retina iPads & phones)
    const syncCanvasDimensions = useCallback(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvasDimsRef.current = { width, height };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderElementsToContext(
          ctx,
          activeElement ? [...elements, activeElement] : elements,
          width,
          height
        );
      }
    }, [activeElement, elements, canvasHeight]);

    useEffect(() => {
      syncCanvasDimensions();
      const container = containerRef.current;
      if (!container || typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => syncCanvasDimensions());
      observer.observe(container);
      return () => observer.disconnect();
    }, [syncCanvasDimensions]);

    // Redraw whenever committed elements or live preview shape/stroke update
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width, height } = canvasDimsRef.current;
      renderElementsToContext(
        ctx,
        activeElement ? [...elements, activeElement] : elements,
        width,
        height
      );
    }, [elements, activeElement]);

    /**
     * Export a crisp, transparent-background PNG tightly cropped to all drawn strokes & shapes
     * with clean padding so diagrams adapt seamlessly to any card theme.
     */
    const buildTransparentSketch = useCallback(
      (sourceElements: SketchElement[], scale = 2): NoteSketch | null => {
        if (sourceElements.length === 0) return null;
        const { width, height } = canvasDimsRef.current;
        const offscreen = document.createElement('canvas');
        const fullW = Math.floor(width * scale);
        const fullH = Math.floor(height * scale);
        offscreen.width = fullW;
        offscreen.height = fullH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) return null;

        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        renderElementsToContext(ctx, sourceElements, width, height);

        // Compute tight non-transparent bounding box to trim excess blank margins
        const imgData = ctx.getImageData(0, 0, fullW, fullH).data;
        let minX = fullW;
        let minY = fullH;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < fullH; y += 1) {
          const rowOffset = y * fullW * 4;
          for (let x = 0; x < fullW; x += 1) {
            if (imgData[rowOffset + x * 4 + 3] > 6) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        // If all strokes were erased away, return null
        if (maxX < minX || maxY < minY) {
          return null;
        }

        const pad = Math.round(18 * scale);
        const cropX = Math.max(0, minX - pad);
        const cropY = Math.max(0, minY - pad);
        const cropW = Math.min(fullW - cropX, maxX - minX + 1 + pad * 2);
        const cropH = Math.min(fullH - cropY, maxY - minY + 1 + pad * 2);

        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, cropW);
        cropped.height = Math.max(1, cropH);
        const cropCtx = cropped.getContext('2d');
        if (!cropCtx) return null;

        cropCtx.drawImage(
          offscreen,
          cropX,
          cropY,
          cropW,
          cropH,
          0,
          0,
          cropW,
          cropH
        );

        return {
          id: createSketchId(),
          dataUrl: cropped.toDataURL('image/png'),
          createdAt: Date.now(),
        };
      },
      []
    );

    // Expose imperative handle so Quick Capture's top-bar Save Card can attach an active sketch directly
    useImperativeHandle(
      ref,
      () => ({
        hasStrokes: () => elements.length > 0,
        exportSketch: () => buildTransparentSketch(elements, 2),
      }),
      [elements, buildTransparentSketch]
    );

    const getPointFromPointerEvent = (
      e: React.PointerEvent<HTMLCanvasElement>
    ): StrokePoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const pressure =
        e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        pressure,
      };
    };

    const shouldAcceptPointer = (
      e: React.PointerEvent<HTMLCanvasElement>
    ): boolean => {
      if (e.pointerType === 'mouse') return e.button === 0;
      if (e.pointerType === 'pen') return true;
      if (e.pointerType === 'touch') return !penOnly;
      return true;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!shouldAcceptPointer(e)) return;
      e.preventDefault();
      if (colorMenuOpen) setColorMenuOpen(false);
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointerIdRef.current = e.pointerId;
      setErrorMsg(null);

      const pt = getPointFromPointerEvent(e);
      if (tool === 'pen' || tool === 'eraser') {
        setActiveElement({
          kind: 'freehand',
          points: [pt],
          tool,
          size: numericSize,
          color: penColor,
        });
      } else {
        setActiveElement({
          kind: tool,
          startX: pt.x,
          startY: pt.y,
          endX: pt.x,
          endY: pt.y,
          size: numericSize,
          color: penColor,
          constrain: e.shiftKey,
        });
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      const pt = getPointFromPointerEvent(e);
      setActiveElement((prev) => {
        if (!prev) return null;
        if (prev.kind === 'freehand') {
          return { ...prev, points: [...prev.points, pt] };
        }
        return {
          ...prev,
          endX: pt.x,
          endY: pt.y,
          constrain: e.shiftKey,
        };
      });
    };

    const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerIdRef.current !== e.pointerId) return;
      e.preventDefault();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      activePointerIdRef.current = null;

      setActiveElement((current) => {
        if (!current) return null;
        if (current.kind === 'freehand') {
          if (current.points.length > 0) {
            setElements((prev) => [...prev, current]);
            setRedoStack([]);
          }
        } else {
          const dist = Math.hypot(
            current.endX - current.startX,
            current.endY - current.startY
          );
          if (dist >= 4) {
            setElements((prev) => [...prev, current]);
            setRedoStack([]);
          }
        }
        return null;
      });
    };

    const handleUndo = () => {
      setElements((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        setRedoStack((r) => [...r, last]);
        return prev.slice(0, -1);
      });
    };

    const handleRedo = () => {
      setRedoStack((prev) => {
        if (prev.length === 0) return prev;
        const restored = prev[prev.length - 1];
        setElements((s) => [...s, restored]);
        return prev.slice(0, -1);
      });
    };

    const handleClear = () => {
      setElements([]);
      setRedoStack([]);
      setActiveElement(null);
      setErrorMsg(null);
    };

    const handleInsertSketch = () => {
      if (elements.length === 0) {
        setErrorMsg('Draw a sketch or diagram before inserting.');
        return;
      }
      const sketch = buildTransparentSketch(elements, 2);
      if (!sketch) {
        setErrorMsg('Canvas is blank—draw a sketch before inserting.');
        return;
      }
      onInsertSketch(sketch);
      setElements([]);
      setRedoStack([]);
      setActiveElement(null);
      setErrorMsg(null);
    };

    const colorPopoverPortal =
      colorMenuOpen && colorMenuPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={colorPopoverRef}
              role="dialog"
              aria-label="Choose stroke color"
              style={{ top: colorMenuPos.top, left: colorMenuPos.left }}
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="fixed z-[70] w-[260px] rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_16px_40px_-10px_rgba(0,0,0,0.18)] p-3.5 space-y-3 no-print"
            >
              {COLOR_PALETTES.map((palette) => (
                <div key={palette.group} className="space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                    {palette.group}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {palette.swatches.map((swatch) => {
                      const active =
                        penColor.toUpperCase() === swatch.hex.toUpperCase();
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => selectColor(swatch.hex, true)}
                          aria-label={swatch.label}
                          aria-pressed={active}
                          title={`${swatch.label} (${swatch.hex})`}
                          className="min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-muted)]/70 transition-colors cursor-pointer"
                        >
                          <span
                            className={`w-9 h-9 min-w-[36px] min-h-[36px] rounded-full transition-transform ${
                              swatch.lightBorder
                                ? 'border border-[var(--border-strong)]'
                                : 'border border-black/10'
                            } ${
                              active
                                ? 'ring-2 ring-offset-2 ring-[var(--text-primary)] ring-offset-[var(--surface)] scale-105'
                                : 'hover:scale-105'
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Custom Color Picker + Hex Input */}
              <div className="pt-2.5 border-t border-[var(--border)]/70 space-y-1.5">
                <label
                  htmlFor="sketch-custom-hex"
                  className="block text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-0.5"
                >
                  Custom Color
                </label>
                <div className="flex items-center gap-2">
                  <label
                    className="relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 inline-flex items-center justify-center cursor-pointer shrink-0 hover:border-[var(--border-strong)] transition-colors"
                    title="Pick any custom color"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg ${
                        isLightHex(penColor)
                          ? 'border border-[var(--border-strong)]'
                          : 'border border-black/10'
                      }`}
                      style={{ backgroundColor: penColor }}
                      aria-hidden="true"
                    />
                    <input
                      type="color"
                      aria-label="Pick custom stroke color"
                      value={penColor}
                      onChange={(e) => selectColor(e.target.value, false)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </label>

                  <input
                    id="sketch-custom-hex"
                    type="text"
                    value={hexInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHexInput(val);
                      const parsed = normalizeHexColor(val);
                      if (parsed) {
                        setPenColor(parsed);
                        setTool((prev) => (prev === 'eraser' ? 'pen' : prev));
                      }
                    }}
                    onBlur={() => {
                      const parsed = normalizeHexColor(hexInput);
                      if (parsed) {
                        setPenColor(parsed);
                        setHexInput(parsed);
                      } else {
                        setHexInput(penColor);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const parsed = normalizeHexColor(hexInput);
                        if (parsed) {
                          selectColor(parsed, true);
                        }
                      }
                    }}
                    placeholder="#1C1917"
                    maxLength={7}
                    spellCheck={false}
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] font-mono text-sm uppercase tracking-wide text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:bg-[var(--surface)] focus:border-[var(--border-strong)]"
                  />
                </div>
              </div>
            </div>,
            document.body
          )
        : null;

    const activeToolMeta = TOOL_OPTIONS.find((t) => t.id === tool) ?? TOOL_OPTIONS[0];
    const ActiveToolIcon = activeToolMeta.icon;
    const activeStrokeMeta =
      STROKE_WIDTH_OPTIONS.find((s) => s.id === strokeWidth) ?? STROKE_WIDTH_OPTIONS[1];

    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-2.5 md:gap-3">
        {/* Mobile Compact Non-Scrolling 7-Control Sketch Toolbar (< 768px) */}
        <div className="md:hidden shrink-0 flex items-center justify-between gap-1 py-0.5">
          {/* 1. Tool Dropdown Button */}
          <div ref={mobileToolRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMobileToolMenuOpen((v) => !v);
                setMobileStrokeMenuOpen(false);
                setColorMenuOpen(false);
              }}
              aria-haspopup="listbox"
              aria-expanded={mobileToolMenuOpen}
              aria-label={`Tool: ${activeToolMeta.label}`}
              title={`Tool: ${activeToolMeta.label}`}
              className="h-9 px-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] inline-flex items-center gap-1 text-[var(--text-primary)] cursor-pointer"
            >
              <ActiveToolIcon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
            </button>
            {mobileToolMenuOpen && (
              <div
                role="listbox"
                aria-label="Sketch drawing tool"
                className="absolute left-0 top-[calc(100%+6px)] z-50 w-40 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1"
              >
                {TOOL_OPTIONS.map((item) => {
                  const Icon = item.icon;
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setTool(item.id);
                        setMobileToolMenuOpen(false);
                      }}
                      className={`w-full px-2.5 min-h-[38px] rounded-lg flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Ink Color Picker Button */}
          <button
            type="button"
            onClick={() => {
              setMobileToolMenuOpen(false);
              setMobileStrokeMenuOpen(false);
              setColorMenuOpen((v) => !v);
            }}
            aria-haspopup="dialog"
            aria-expanded={colorMenuOpen}
            aria-label={`Stroke color (${penColor})`}
            title="Choose stroke color"
            className="w-9 h-9 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <span
              className={`w-5 h-5 rounded-full ring-2 ring-offset-2 ring-[var(--text-primary)]/25 ring-offset-[var(--surface)] ${
                isLightHex(penColor)
                  ? 'border border-[var(--border-strong)]'
                  : 'border border-black/10'
              } ${tool === 'eraser' ? 'opacity-50' : ''}`}
              style={{ backgroundColor: penColor }}
              aria-hidden="true"
            />
          </button>

          {/* 3. Stroke Thickness Dropdown Button */}
          <div ref={mobileStrokeRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMobileStrokeMenuOpen((v) => !v);
                setMobileToolMenuOpen(false);
                setColorMenuOpen(false);
              }}
              aria-haspopup="listbox"
              aria-expanded={mobileStrokeMenuOpen}
              aria-label={`Stroke width: ${activeStrokeMeta.label}`}
              title={`Stroke width: ${activeStrokeMeta.label}`}
              className="h-9 px-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] inline-flex items-center gap-1 text-[var(--text-primary)] cursor-pointer"
            >
              <span className="w-4 h-4 inline-flex items-center justify-center">
                <span className={`${activeStrokeMeta.dotClass} rounded-full bg-current`} aria-hidden="true" />
              </span>
              <IconChevronDown className="w-3 h-3 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
            </button>
            {mobileStrokeMenuOpen && (
              <div
                role="listbox"
                aria-label="Stroke width"
                className="absolute left-1/2 -translate-x-1/2 top-[calc(100%+6px)] z-50 rounded-xl bg-[var(--surface)] border border-[var(--border)] shadow-lg p-1 flex items-center gap-1"
              >
                {STROKE_WIDTH_OPTIONS.map((opt) => {
                  const active = strokeWidth === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      aria-label={opt.label}
                      title={opt.label}
                      onClick={() => {
                        setStrokeWidth(opt.id);
                        setMobileStrokeMenuOpen(false);
                      }}
                      className={`w-9 h-9 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60'
                      }`}
                    >
                      <span className={`${opt.dotClass} rounded-full bg-current`} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Grid Toggle */}
          <button
            type="button"
            onClick={() => setShowDotGrid((v) => !v)}
            aria-pressed={showDotGrid}
            aria-label="Toggle dot grid"
            title="Toggle dot grid"
            className={`w-9 h-9 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
              showDotGrid
                ? 'theme-cta border-transparent'
                : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)]'
            }`}
          >
            <IconGridDots className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>

          {/* 5. Undo */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={elements.length === 0}
            aria-label="Undo last stroke or shape"
            title="Undo"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconArrowBackUp className="w-4 h-4" stroke={1.75} />
          </button>

          {/* 6. Redo */}
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo last stroke or shape"
            title="Redo"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconArrowForwardUp className="w-4 h-4" stroke={1.75} />
          </button>

          {/* 7. Clear */}
          <button
            type="button"
            onClick={handleClear}
            disabled={elements.length === 0}
            aria-label="Clear sketch canvas"
            title="Clear canvas"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] disabled:opacity-35 cursor-pointer transition-colors shrink-0"
          >
            <IconTrash className="w-4 h-4" stroke={1.75} />
          </button>
        </div>

        {/* Desktop & Tablet Expanded Sketch Toolbar (>= 768px) */}
        <div className="hidden md:flex shrink-0 items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 -mx-0.5 px-0.5">
          {/* 1. Tools Pill Group: Pen, Line, Arrow, Rectangle, Circle, Eraser */}
          <div
            className="inline-flex items-center p-1 gap-0.5 md:gap-0 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] shrink-0"
            role="radiogroup"
            aria-label="Sketch drawing tool"
          >
            {TOOL_OPTIONS.map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <React.Fragment key={item.id}>
                  {item.id === 'eraser' && (
                    <span
                      className="w-px h-5 bg-[var(--border)] mx-0.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={item.label}
                    title={item.title}
                    onClick={() => setTool(item.id)}
                    className={`w-8 h-8 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] inline-flex items-center justify-center rounded-full transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* 2. Style Controls: Single-Swatch Color Picker + Compact Stroke Width */}
          <button
            ref={colorBtnRef}
            type="button"
            onClick={() => setColorMenuOpen((v) => !v)}
            aria-haspopup="dialog"
            aria-expanded={colorMenuOpen}
            aria-label={`Stroke color (${penColor})`}
            title="Choose stroke color"
            className={`w-8 h-8 md:w-11 md:h-11 md:min-h-[44px] md:min-w-[44px] rounded-full border inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              colorMenuOpen
                ? 'bg-[var(--surface)] border-[var(--text-primary)]/40 shadow-xs'
                : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
            }`}
          >
            <span
              className={`w-5 h-5 md:w-6 md:h-6 rounded-full ring-2 ring-offset-2 ring-[var(--text-primary)]/25 ring-offset-[var(--surface)] transition-transform ${
                isLightHex(penColor)
                  ? 'border border-[var(--border-strong)]'
                  : 'border border-black/10'
              } ${tool === 'eraser' ? 'opacity-50' : ''}`}
              style={{ backgroundColor: penColor }}
              aria-hidden="true"
            />
          </button>

          <div
            className="inline-flex items-center p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] shrink-0"
            role="radiogroup"
            aria-label="Stroke width"
          >
            {STROKE_WIDTH_OPTIONS.map((opt) => {
              const active = strokeWidth === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={opt.label}
                  title={opt.label}
                  onClick={() => setStrokeWidth(opt.id)}
                  className={`w-10 h-11 min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-full transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span
                    className={`${opt.dotClass} rounded-full bg-current`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          {/* Dot-Grid Toggle */}
          <button
            type="button"
            onClick={() => setShowDotGrid((v) => !v)}
            aria-pressed={showDotGrid}
            aria-label="Toggle dot grid"
            title="Toggle dot grid"
            className={`w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer shrink-0 ${
              showDotGrid
                ? 'theme-cta border-transparent'
                : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
            }`}
          >
            <IconGridDots className="w-4 h-4" stroke={1.75} aria-hidden="true" />
          </button>

          {/* 3. History & Actions: Undo / Redo / Clear */}
          <div className="inline-flex items-center gap-0.5 shrink-0 ml-auto pl-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={elements.length === 0}
              aria-label="Undo last stroke or shape"
              title="Undo"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconArrowBackUp className="w-4 h-4" stroke={1.75} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo last stroke or shape"
              title="Redo"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconArrowForwardUp className="w-4 h-4" stroke={1.75} />
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={elements.length === 0}
              aria-label="Clear sketch canvas"
              title="Clear canvas"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] disabled:opacity-35 cursor-pointer transition-colors"
            >
              <IconTrash className="w-4 h-4" stroke={1.75} />
            </button>
          </div>
        </div>

        {/* Pressure-Sensitive HTML5 Drawing & Diagram Canvas */}
        <div
          ref={containerRef}
          className={`relative w-full flex-1 min-h-0 md:min-h-[240px] rounded-xl border border-[var(--border)] overflow-hidden select-none touch-none overscroll-none ${
            showDotGrid ? 'handwrite-dot-grid' : 'bg-[var(--surface)]'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
            style={{ touchAction: 'none' }}
            className={`block w-full h-full touch-none ${
              tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'
            }`}
          />

          {elements.length === 0 && !activeElement && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-[var(--text-secondary)]">
                Sketch diagrams or illustrations freely
              </p>
            </div>
          )}
        </div>

        {errorMsg && (
          <p className="text-sm font-medium" style={{ color: 'var(--danger-fg)' }}>
            {errorMsg}
          </p>
        )}

        {/* Canvas Footer Controls */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-2">
          {hasTouch ? (
            <button
              type="button"
              onClick={() => setPenOnly((v) => !v)}
              aria-pressed={penOnly}
              title="Restrict drawing to Apple Pencil / stylus so your palm or finger can scroll"
              className={`hidden md:inline-flex items-center gap-1.5 px-3.5 min-h-[44px] text-sm font-medium rounded-full border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                penOnly
                  ? 'badge-literature'
                  : 'bg-[var(--surface)] text-[var(--text-secondary)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <span>{penOnly ? 'Stylus Only' : 'Touch + Stylus'}</span>
            </button>
          ) : (
            <span className="hidden md:inline-flex text-xs sm:text-sm text-[var(--text-muted)] min-h-[44px] items-center">
              Saves as a transparent drawing alongside your note
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}

            <button
              type="button"
              onClick={handleInsertSketch}
              disabled={elements.length === 0}
              className="inline-flex items-center gap-2 px-5 min-h-[44px] text-sm font-medium theme-cta disabled:opacity-45 rounded-full shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <IconBrush className="w-4 h-4" stroke={1.75} aria-hidden="true" />
              <span>Insert Sketch</span>
            </button>
          </div>
        </div>

        {colorPopoverPortal}
      </div>
    );
  }
);
