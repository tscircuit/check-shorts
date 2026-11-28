import { CircuitToCanvasDrawer } from "circuit-to-canvas";
import type {
  AnyCircuitElement,
  LayerRef,
  PcbRenderLayer,
  PcbTrace,
} from "circuit-json";
import type { Bounds } from "@tscircuit/math-utils";
import { BitmapCanvasContext } from "./bitmap-canvas";

const getTraceLayerSegments = (
  trace: PcbTrace,
  layer: LayerRef,
): PcbTrace[] => {
  const segments: PcbTrace[] = [];
  let currentRoute: PcbTrace["route"] = [];

  const flushCurrentRoute = () => {
    if (currentRoute.length < 2) {
      currentRoute = [];
      return;
    }

    segments.push({
      ...trace,
      pcb_trace_id: `${trace.pcb_trace_id}_${layer}_${segments.length}`,
      route: currentRoute,
    });
    currentRoute = [];
  };

  for (let i = 0; i < trace.route.length; i++) {
    const point = trace.route[i]!;
    if ("layer" in point && point.layer === layer) {
      currentRoute.push(point);
      continue;
    }

    if (point.route_type === "via") {
      const prevWire = currentRoute[currentRoute.length - 1];
      if (
        prevWire &&
        prevWire.route_type === "wire" &&
        (prevWire.x !== point.x || prevWire.y !== point.y)
      ) {
        currentRoute.push({
          route_type: "wire",
          x: point.x,
          y: point.y,
          width: prevWire.width,
          layer,
        });
      }
      flushCurrentRoute();

      const nextPoint = trace.route[i + 1];
      if (
        nextPoint &&
        nextPoint.route_type === "wire" &&
        nextPoint.layer === layer &&
        (nextPoint.x !== point.x || nextPoint.y !== point.y)
      ) {
        currentRoute = [
          {
            route_type: "wire",
            x: point.x,
            y: point.y,
            width: nextPoint.width,
            layer,
          },
        ];
      }
      continue;
    }

    flushCurrentRoute();
  }

  flushCurrentRoute();
  return segments;
};

const getPcbLayerElements = (
  elements: AnyCircuitElement[],
  layer: LayerRef,
): AnyCircuitElement[] => {
  const layerElements: AnyCircuitElement[] = [];

  for (const element of elements) {
    if (element.type === "pcb_trace") {
      layerElements.push(...getTraceLayerSegments(element, layer));
    } else {
      layerElements.push(element);
    }
  }

  return layerElements;
};

export const createPcbGroupMask = ({
  elements,
  bounds,
  width,
  height,
  layer,
}: {
  elements: AnyCircuitElement[];
  bounds: Bounds;
  width: number;
  height: number;
  layer: LayerRef;
}): Uint8Array => {
  const ctx = new BitmapCanvasContext(width, height);
  const drawer = new CircuitToCanvasDrawer(ctx);
  const renderLayer = `${layer}_copper` as PcbRenderLayer;
  const layerElements = getPcbLayerElements(elements, layer);

  drawer.setCameraBounds(bounds);
  drawer.drawElements(layerElements, {
    layers: [renderLayer],
  });
  return ctx.pixels;
};
