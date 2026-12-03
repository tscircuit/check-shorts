import { expect, test } from "bun:test";
import type { AnyCircuitElement } from "circuit-json";
import { getBoardBounds } from "../lib/bitmap-geometry";
import { findBitmapShorts } from "../lib/node-bitmap-short-detector";

test("detects shorts across multiple pcb_board elements in pcb and gerber modes", async () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "board_1",
      center: { x: 0, y: 0 },
      width: 20,
      height: 20,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "pcb_board",
      pcb_board_id: "board_2",
      center: { x: 40, y: 0 },
      width: 20,
      height: 20,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_1",
      shape: "rect",
      layer: "top",
      x: 40,
      y: 0,
      width: 2,
      height: 2,
      is_covered_with_solder_mask: false,
    },
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_2",
      shape: "rect",
      layer: "top",
      x: 40.5,
      y: 0,
      width: 2,
      height: 2,
      is_covered_with_solder_mask: false,
    },
  ];

  expect(getBoardBounds(circuitJson)).toEqual({
    minX: -10,
    maxX: 50,
    minY: -10,
    maxY: 10,
  });

  const pcbShorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
  expect(pcbShorts).toHaveLength(1);
  expect(pcbShorts[0]?.center.x).toBeCloseTo(40.25, 0);

  const gerberShorts = await findBitmapShorts(circuitJson, { mode: "gerber" });
  expect(gerberShorts).toHaveLength(1);
  expect(gerberShorts[0]?.center.x).toBeCloseTo(40.25, 0);
});

test("detects shorts in board-less Circuit JSON outside the default viewport", async () => {
  const circuitJson: AnyCircuitElement[] = [
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_1",
      shape: "rect",
      layer: "top",
      x: 25,
      y: 0,
      width: 2,
      height: 2,
      is_covered_with_solder_mask: false,
    },
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_2",
      shape: "rect",
      layer: "top",
      x: 25.5,
      y: 0,
      width: 2,
      height: 2,
      is_covered_with_solder_mask: false,
    },
  ];

  const bounds = getBoardBounds(circuitJson);
  expect(bounds.minX).toBeLessThanOrEqual(23);
  expect(bounds.maxX).toBeGreaterThanOrEqual(27.5);
  expect(bounds.minY).toBeLessThanOrEqual(-1.5);
  expect(bounds.maxY).toBeGreaterThanOrEqual(1.5);

  const shorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
  expect(shorts).toHaveLength(1);
  expect(shorts[0]?.center.x).toBeCloseTo(25.25, 0);
});

test("pads zero-span board-less PCB elements and falls back for empty circuits", () => {
  const horizontalTrace: AnyCircuitElement[] = [
    {
      type: "pcb_trace",
      pcb_trace_id: "trace_1",
      route: [
        { route_type: "wire", x: 20, y: 5, width: 0.2, layer: "top" },
        { route_type: "wire", x: 30, y: 5, width: 0.2, layer: "top" },
      ],
    },
  ];

  const traceBounds = getBoardBounds(horizontalTrace);
  expect(traceBounds).toEqual({
    minX: 19,
    maxX: 31,
    minY: 4,
    maxY: 6,
  });

  expect(getBoardBounds([])).toEqual({
    minX: -10,
    maxX: 10,
    minY: -10,
    maxY: 10,
  });
});
