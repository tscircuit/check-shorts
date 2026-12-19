import {
  type Bounds,
  type Point,
  type Polygon,
  getBoundsFromPoints,
  isPointInsidePolygon,
  pointToSegmentDistance,
} from "@tscircuit/math-utils";
import {
  applyToPoint,
  identity,
  inverse,
  type Matrix,
} from "transformation-matrix";

type PolygonPath = {
  type: "polygon";
  points: Polygon;
};

type CirclePath = {
  type: "circle";
  center: Point;
  radius: number;
};

type PathPart = PolygonPath | CirclePath;

type CanvasStyle = string | CanvasGradient | CanvasPattern;

type CanvasState = {
  transform: Matrix;
  fillStyle: CanvasStyle;
  strokeStyle: CanvasStyle;
  globalAlpha: number;
  lineWidth: number;
  lineCap: "butt" | "round" | "square";
  lineJoin: "bevel" | "round" | "miter";
  font: string;
  textAlign: "start" | "end" | "left" | "right" | "center";
};

const TWO_PI = Math.PI * 2;

const getArcSweep = (
  startAngle: number,
  endAngle: number,
  counterclockwise: boolean,
): { delta: number; fullCircle: boolean } => {
  const rawDelta = endAngle - startAngle;
  if (!counterclockwise && rawDelta >= TWO_PI - 1e-6) {
    return { delta: TWO_PI, fullCircle: true };
  }
  if (counterclockwise && rawDelta <= -TWO_PI + 1e-6) {
    return { delta: -TWO_PI, fullCircle: true };
  }
  if (Math.abs(rawDelta) < 1e-12) {
    return { delta: 0, fullCircle: false };
  }
  const mod = ((rawDelta % TWO_PI) + TWO_PI) % TWO_PI;
  if (!counterclockwise) {
    return mod < 1e-9
      ? { delta: TWO_PI, fullCircle: true }
      : { delta: mod, fullCircle: false };
  }
  return mod < 1e-9
    ? { delta: -TWO_PI, fullCircle: true }
    : { delta: mod - TWO_PI, fullCircle: false };
};

const isUniformTransform = (matrix: Matrix): boolean => {
  const sx = Math.hypot(matrix.a, matrix.b);
  const sy = Math.hypot(matrix.c, matrix.d);
  const dot = matrix.a * matrix.c + matrix.b * matrix.d;
  const scaleRef = Math.max(1, sx, sy);
  return (
    Math.abs(sx - sy) <= 1e-6 * scaleRef &&
    Math.abs(dot) <= 1e-6 * scaleRef * scaleRef
  );
};

const createBitmapCanvasSurface = (width: number, height: number) =>
  Object.assign(Object.create(null), { width, height }) as {
    width: number;
    height: number;
  };

const transformPoint = (matrix: Matrix, point: Point): Point =>
  applyToPoint(matrix, point) as Point;

const getBounds = (parts: PathPart[]): Bounds => {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const part of parts) {
    if (part.type === "circle") {
      minX = Math.min(minX, part.center.x - part.radius);
      minY = Math.min(minY, part.center.y - part.radius);
      maxX = Math.max(maxX, part.center.x + part.radius);
      maxY = Math.max(maxY, part.center.y + part.radius);
      continue;
    }

    const bounds = getBoundsFromPoints([...part.points]);
    if (!bounds) continue;

    minX = Math.min(minX, bounds.minX);
    minY = Math.min(minY, bounds.minY);
    maxX = Math.max(maxX, bounds.maxX);
    maxY = Math.max(maxY, bounds.maxY);
  }

  return {
    minX: Math.floor(minX),
    minY: Math.floor(minY),
    maxX: Math.ceil(maxX),
    maxY: Math.ceil(maxY),
  };
};

export class BitmapCanvasContext {
  canvas: { width: number; height: number };
  pixels: Uint8Array;
  fillStyle: CanvasStyle = "#000";
  strokeStyle: CanvasStyle = "#000";
  globalAlpha = 1;
  lineWidth = 1;
  lineCap: "butt" | "round" | "square" = "butt";
  lineJoin: "bevel" | "round" | "miter" = "miter";
  font = "10px sans-serif";
  textAlign: "start" | "end" | "left" | "right" | "center" = "start";

  private transform = identity();
  private stateStack: CanvasState[] = [];
  private pathParts: PathPart[] = [];
  private currentPolygon: Point[] | null = null;

  constructor(width: number, height: number) {
    // This context does not support offscreen drawing layers. A null-prototype
    // surface prevents renderers from mistaking Object for a canvas constructor
    // and lets them use their custom-context fallback.
    this.canvas = createBitmapCanvasSurface(width, height);
    this.pixels = new Uint8Array(width * height);
  }

  beginPath(): void {
    this.pathParts = [];
    this.currentPolygon = null;
  }

  closePath(): void {
    this.finishCurrentPolygon();
  }

  moveTo(x: number, y: number): void {
    this.finishCurrentPolygon();
    this.currentPolygon = [transformPoint(this.transform, { x, y })];
  }

  lineTo(x: number, y: number): void {
    if (!this.currentPolygon) this.currentPolygon = [];
    this.currentPolygon.push(transformPoint(this.transform, { x, y }));
  }

  rect(x: number, y: number, width: number, height: number): void {
    this.finishCurrentPolygon();
    this.pathParts.push({
      type: "polygon",
      points: [
        transformPoint(this.transform, { x, y }),
        transformPoint(this.transform, { x: x + width, y }),
        transformPoint(this.transform, { x: x + width, y: y + height }),
        transformPoint(this.transform, { x, y: y + height }),
      ],
    });
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false,
  ): void {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(radius) ||
      !Number.isFinite(startAngle) ||
      !Number.isFinite(endAngle)
    ) {
      return;
    }
    if (radius < 0) {
      throw new RangeError(
        `Failed to execute 'arc': The radius provided (${radius}) is negative.`,
      );
    }

    const { delta, fullCircle } = getArcSweep(
      startAngle,
      endAngle,
      counterclockwise,
    );
    const center = transformPoint(this.transform, { x, y });
    const sx = Math.hypot(this.transform.a, this.transform.b);
    const sy = Math.hypot(this.transform.c, this.transform.d);
    const scaledRadius = radius * Math.max(sx, sy);

    if (fullCircle && isUniformTransform(this.transform)) {
      this.finishCurrentPolygon();
      this.pathParts.push({
        type: "circle",
        center,
        radius: radius * sx,
      });
      return;
    }

    if (!this.currentPolygon) this.currentPolygon = [];
    if (radius === 0 || delta === 0) {
      this.currentPolygon.push(
        transformPoint(this.transform, {
          x: x + Math.cos(startAngle) * radius,
          y: y + Math.sin(startAngle) * radius,
        }),
      );
      return;
    }

    const steps = Math.min(
      256,
      Math.max(
        8,
        Math.ceil(Math.abs(delta) / 0.15),
        Math.ceil((Math.abs(delta) * scaledRadius) / 2),
      ),
    );
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + (delta * i) / steps;
      this.currentPolygon.push(
        transformPoint(this.transform, {
          x: x + Math.cos(t) * radius,
          y: y + Math.sin(t) * radius,
        }),
      );
    }
  }

  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void {
    if (
      !Number.isFinite(x1) ||
      !Number.isFinite(y1) ||
      !Number.isFinite(x2) ||
      !Number.isFinite(y2) ||
      !Number.isFinite(radius)
    ) {
      return;
    }
    if (radius < 0) {
      throw new RangeError(
        `Failed to execute 'arcTo': The radius provided (${radius}) is negative.`,
      );
    }

    if (!this.currentPolygon || this.currentPolygon.length === 0) {
      this.moveTo(x1, y1);
      return;
    }

    const det =
      this.transform.a * this.transform.d - this.transform.b * this.transform.c;
    if (Math.abs(det) < 1e-12) {
      this.lineTo(x1, y1);
      return;
    }

    const lastWorld = this.currentPolygon[this.currentPolygon.length - 1]!;
    const p0 = applyToPoint(inverse(this.transform), lastWorld) as Point;

    const dx1 = p0.x - x1;
    const dy1 = p0.y - y1;
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = x2 - x1;
    const dy2 = y2 - y1;
    const len2 = Math.hypot(dx2, dy2);

    if (radius === 0 || len1 < 1e-9 || len2 < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }

    const u1x = dx1 / len1;
    const u1y = dy1 / len1;
    const u2x = dx2 / len2;
    const u2y = dy2 / len2;

    const cross = u1x * u2y - u1y * u2x;
    if (Math.abs(cross) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }

    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const halfAngle = Math.acos(dot) / 2;
    const tanHalf = Math.tan(halfAngle);
    const sinHalf = Math.sin(halfAngle);
    if (Math.abs(tanHalf) < 1e-9 || Math.abs(sinHalf) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }

    const tangentDist = radius / tanHalf;
    const t1x = x1 + u1x * tangentDist;
    const t1y = y1 + u1y * tangentDist;
    const t2x = x1 + u2x * tangentDist;
    const t2y = y1 + u2y * tangentDist;

    const bx = u1x + u2x;
    const by = u1y + u2y;
    const bLen = Math.hypot(bx, by);
    if (bLen < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }

    const centerDist = radius / sinHalf;
    const cx = x1 + (bx / bLen) * centerDist;
    const cy = y1 + (by / bLen) * centerDist;

    const startAngle = Math.atan2(t1y - cy, t1x - cx);
    const endAngle = Math.atan2(t2y - cy, t2x - cx);
    this.arc(cx, cy, radius, startAngle, endAngle, cross > 0);
  }

  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
    counterclockwise = false,
  ): void {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(radiusX) ||
      !Number.isFinite(radiusY) ||
      !Number.isFinite(rotation) ||
      !Number.isFinite(startAngle) ||
      !Number.isFinite(endAngle)
    ) {
      return;
    }
    if (radiusX < 0 || radiusY < 0) {
      throw new RangeError(
        "Failed to execute 'ellipse': The radius provided is negative.",
      );
    }

    const { delta } = getArcSweep(startAngle, endAngle, counterclockwise);
    if (!this.currentPolygon) this.currentPolygon = [];
    const scale = Math.max(
      Math.hypot(this.transform.a, this.transform.b),
      Math.hypot(this.transform.c, this.transform.d),
    );
    const maxScaledRadius = Math.max(radiusX, radiusY) * scale;
    const steps = Math.min(
      256,
      Math.max(
        16,
        Math.ceil(Math.abs(delta) / 0.15),
        Math.ceil((Math.abs(delta) * maxScaledRadius) / 2),
      ),
    );
    const cosRot = Math.cos(rotation);
    const sinRot = Math.sin(rotation);
    for (let i = 0; i <= steps; i++) {
      const t = startAngle + (delta * i) / steps;
      const localX = Math.cos(t) * radiusX;
      const localY = Math.sin(t) * radiusY;
      this.currentPolygon.push(
        transformPoint(this.transform, {
          x: x + localX * cosRot - localY * sinRot,
          y: y + localX * sinRot + localY * cosRot,
        }),
      );
    }
  }

  fill(): void {
    this.finishCurrentPolygon();
    if (this.globalAlpha <= 0) return;
    this.rasterizeFill(this.pathParts);
  }

  stroke(): void {
    this.finishCurrentPolygon();
    if (this.globalAlpha <= 0) return;
    for (const part of this.pathParts) {
      if (part.type !== "polygon") continue;
      this.rasterizeStroke(part.points, this.lineWidth);
    }
  }

  fillRect(x: number, y: number, width: number, height: number): void {
    this.beginPath();
    this.rect(x, y, width, height);
    this.fill();
  }

  save(): void {
    this.stateStack.push({
      transform: { ...this.transform },
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      globalAlpha: this.globalAlpha,
      lineWidth: this.lineWidth,
      lineCap: this.lineCap,
      lineJoin: this.lineJoin,
      font: this.font,
      textAlign: this.textAlign,
    });
  }

  restore(): void {
    const state = this.stateStack.pop();
    if (!state) {
      this.transform = identity();
      return;
    }
    this.transform = state.transform;
    this.fillStyle = state.fillStyle;
    this.strokeStyle = state.strokeStyle;
    this.globalAlpha = state.globalAlpha;
    this.lineWidth = state.lineWidth;
    this.lineCap = state.lineCap;
    this.lineJoin = state.lineJoin;
    this.font = state.font;
    this.textAlign = state.textAlign;
  }

  clip(): void {}

  translate(x: number, y: number): void {
    this.transform.e += this.transform.a * x + this.transform.c * y;
    this.transform.f += this.transform.b * x + this.transform.d * y;
  }

  rotate(angle: number): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const { a, b, c, d } = this.transform;
    this.transform.a = a * cos + c * sin;
    this.transform.b = b * cos + d * sin;
    this.transform.c = c * cos - a * sin;
    this.transform.d = d * cos - b * sin;
  }

  scale(x: number, y: number): void {
    this.transform.a *= x;
    this.transform.b *= x;
    this.transform.c *= y;
    this.transform.d *= y;
  }

  setLineDash(): void {}
  fillText(): void {}
  measureText(text: string) {
    return { width: text.length * 6 };
  }

  private finishCurrentPolygon(): void {
    if (this.currentPolygon && this.currentPolygon.length > 0) {
      this.pathParts.push({ type: "polygon", points: this.currentPolygon });
    }
    this.currentPolygon = null;
  }

  private rasterizeFill(parts: PathPart[]): void {
    if (parts.length === 0) return;

    const bounds = getBounds(parts);
    const minX = Math.max(0, bounds.minX);
    const minY = Math.max(0, bounds.minY);
    const maxX = Math.min(this.canvas.width - 1, bounds.maxX);
    const maxY = Math.min(this.canvas.height - 1, bounds.maxY);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const point = { x: x + 0.5, y: y + 0.5 };
        let insideCount = 0;

        for (const part of parts) {
          if (part.type === "circle") {
            const distance = Math.hypot(
              point.x - part.center.x,
              point.y - part.center.y,
            );
            if (distance <= part.radius) insideCount++;
          } else if (isPointInsidePolygon(point, part.points)) {
            insideCount++;
          }
        }

        if (insideCount % 2 === 1) this.setPixel(x, y);
      }
    }
  }

  private rasterizeStroke(points: Polygon, width: number): void {
    if (points.length < 2) return;
    const radius = Math.max(0.5, width / 2);
    const bounds = getBounds([{ type: "polygon", points }]);
    const minX = Math.max(0, Math.floor(bounds.minX - radius));
    const minY = Math.max(0, Math.floor(bounds.minY - radius));
    const maxX = Math.min(
      this.canvas.width - 1,
      Math.ceil(bounds.maxX + radius),
    );
    const maxY = Math.min(
      this.canvas.height - 1,
      Math.ceil(bounds.maxY + radius),
    );

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const point = { x: x + 0.5, y: y + 0.5 };
        for (let i = 0; i < points.length - 1; i++) {
          const start = points[i];
          const end = points[i + 1];
          if (!start || !end) continue;
          if (pointToSegmentDistance(point, start, end) <= radius) {
            this.setPixel(x, y);
            break;
          }
        }
      }
    }
  }

  private setPixel(x: number, y: number): void {
    if (x < 0 || y < 0 || x >= this.canvas.width || y >= this.canvas.height) {
      return;
    }
    this.pixels[y * this.canvas.width + x] = 1;
  }
}
