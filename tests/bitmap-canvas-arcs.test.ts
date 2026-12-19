import { describe, expect, test } from "bun:test";
import type { AnyCircuitElement } from "circuit-json";
import { BitmapCanvasContext } from "../lib/bitmap-canvas";
import { findBitmapShorts } from "../lib/node-bitmap-short-detector";

const makeTwoPadBoard = (
  padA: Record<string, unknown>,
  padB: Record<string, unknown>,
): AnyCircuitElement[] =>
  [
    {
      type: "pcb_board",
      pcb_board_id: "board",
      center: { x: 0, y: 0 },
      width: 10,
      height: 10,
      num_layers: 2,
      thickness: 1.6,
      material: "fr4",
    },
    { type: "source_net", source_net_id: "net_a", name: "NET_A" },
    { type: "source_net", source_net_id: "net_b", name: "NET_B" },
    {
      type: "source_component",
      source_component_id: "u1",
      name: "U1",
      ftype: "simple_chip",
    },
    {
      type: "source_component",
      source_component_id: "u2",
      name: "U2",
      ftype: "simple_chip",
    },
    {
      type: "source_port",
      source_port_id: "sp_a",
      source_component_id: "u1",
      name: "P",
      pin_number: 1,
    },
    {
      type: "source_port",
      source_port_id: "sp_b",
      source_component_id: "u2",
      name: "P",
      pin_number: 1,
    },
    {
      type: "source_trace",
      source_trace_id: "st_a",
      connected_source_port_ids: ["sp_a"],
      connected_source_net_ids: ["net_a"],
    },
    {
      type: "source_trace",
      source_trace_id: "st_b",
      connected_source_port_ids: ["sp_b"],
      connected_source_net_ids: ["net_b"],
    },
    {
      type: "pcb_component",
      pcb_component_id: "pc1",
      source_component_id: "u1",
      center: { x: -1, y: 0 },
      width: 2,
      height: 2,
      layer: "top",
      rotation: 0,
    },
    {
      type: "pcb_component",
      pcb_component_id: "pc2",
      source_component_id: "u2",
      center: { x: 1, y: 0 },
      width: 2,
      height: 2,
      layer: "top",
      rotation: 0,
    },
    {
      type: "pcb_port",
      pcb_port_id: "pp_a",
      source_port_id: "sp_a",
      pcb_component_id: "pc1",
      x: (padA.x as number) ?? 0,
      y: (padA.y as number) ?? 0,
      layers: ["top"],
    },
    {
      type: "pcb_port",
      pcb_port_id: "pp_b",
      source_port_id: "sp_b",
      pcb_component_id: "pc2",
      x: (padB.x as number) ?? 0,
      y: (padB.y as number) ?? 0,
      layers: ["top"],
    },
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_a",
      pcb_component_id: "pc1",
      pcb_port_id: "pp_a",
      layer: "top",
      ...padA,
    },
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad_b",
      pcb_component_id: "pc2",
      pcb_port_id: "pp_b",
      layer: "top",
      ...padB,
    },
  ] as AnyCircuitElement[];

describe("BitmapCanvasContext arc, arcTo, and ellipse rasterization", () => {
  test("pcb mode does not report a false short between rounded pads whose square bboxes overlap", async () => {
    // Two 2x2mm pads with 0.8mm corner_radius: square bboxes overlap by 0.1mm
    // near (0, 0), while the rounded copper corners remain ~0.52mm apart.
    const circuitJson = makeTwoPadBoard(
      {
        shape: "rect",
        x: -0.95,
        y: -0.95,
        width: 2,
        height: 2,
        corner_radius: 0.8,
      },
      {
        shape: "rect",
        x: 0.95,
        y: 0.95,
        width: 2,
        height: 2,
        corner_radius: 0.8,
      },
    );

    const pcbShorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
    const gerberShorts = await findBitmapShorts(circuitJson, {
      mode: "gerber",
    });
    expect(gerberShorts).toHaveLength(0);
    expect(pcbShorts).toHaveLength(0);
  });

  test("pcb mode still detects a true short when rounded pads overlap", async () => {
    const circuitJson = makeTwoPadBoard(
      {
        shape: "rect",
        x: -0.7,
        y: -0.7,
        width: 2,
        height: 2,
        corner_radius: 0.8,
      },
      {
        shape: "rect",
        x: 0.7,
        y: 0.7,
        width: 2,
        height: 2,
        corner_radius: 0.8,
      },
    );

    const pcbShorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
    expect(pcbShorts).toHaveLength(1);
  });

  test("pcb mode detects shorts on the left endcap of a horizontal pill pad", async () => {
    // Horizontal pill extends from x=-2 to x=+2 (semicircle radius 0.5 at x=-1.5).
    const circuitJson = makeTwoPadBoard(
      { shape: "pill", x: 0, y: 0, width: 4, height: 1, radius: 0.5 },
      { shape: "rect", x: -1.85, y: 0, width: 0.2, height: 0.2 },
    );

    const pcbShorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
    expect(pcbShorts).toHaveLength(1);
  });

  test("pcb mode detects shorts on the top endcap of a vertical pill pad", async () => {
    // Vertical pill extends from y=-2 to y=+2 (semicircle radius 0.5 at y=+1.5).
    const circuitJson = makeTwoPadBoard(
      { shape: "pill", x: 0, y: 0, width: 1, height: 4, radius: 0.5 },
      { shape: "rect", x: 0, y: 1.85, width: 0.2, height: 0.2 },
    );

    const pcbShorts = await findBitmapShorts(circuitJson, { mode: "pcb" });
    expect(pcbShorts).toHaveLength(1);
  });

  test("arc and ellipse honor the counterclockwise parameter and sweep wrap", () => {
    const ctx = new BitmapCanvasContext(100, 100);
    // Semicircle from 0 to PI counterclockwise covers the TOP half (y < 50).
    ctx.beginPath();
    ctx.moveTo(50, 50);
    ctx.arc(50, 50, 30, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();

    // Point in top half (50, 35) must be filled; bottom half (50, 65) must be empty.
    expect(ctx.pixels[35 * 100 + 50]).toBe(1);
    expect(ctx.pixels[65 * 100 + 50]).toBe(0);

    const ellipseCtx = new BitmapCanvasContext(100, 100);
    ellipseCtx.beginPath();
    ellipseCtx.moveTo(50, 50);
    ellipseCtx.ellipse(50, 50, 30, 20, 0, 0, Math.PI, true);
    ellipseCtx.closePath();
    ellipseCtx.fill();

    expect(ellipseCtx.pixels[40 * 100 + 50]).toBe(1);
    expect(ellipseCtx.pixels[60 * 100 + 50]).toBe(0);
  });

  test("save and restore preserve drawing state properties", () => {
    const ctx = new BitmapCanvasContext(20, 20);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    ctx.save();
    ctx.globalAlpha = 0;
    ctx.lineWidth = 10;
    ctx.restore();
    expect(ctx.globalAlpha).toBe(1);
    expect(ctx.lineWidth).toBe(4);
  });

  test("arcTo handles collinear points, zero radius, and negative radius validation", () => {
    const ctx = new BitmapCanvasContext(40, 40);
    ctx.beginPath();
    ctx.moveTo(5, 5);
    // Collinear points and zero radius should fall back to straight line segments.
    ctx.arcTo(15, 5, 25, 5, 4);
    ctx.arcTo(25, 5, 25, 25, 0);
    ctx.lineTo(25, 25);
    ctx.lineTo(5, 25);
    ctx.closePath();
    ctx.fill();
    expect(ctx.pixels[15 * 40 + 15]).toBe(1);

    expect(() => ctx.arcTo(10, 10, 20, 10, -1)).toThrow(RangeError);
    expect(() => ctx.arc(10, 10, -1, 0, Math.PI)).toThrow(RangeError);
    expect(() => ctx.ellipse(10, 10, -1, 5, 0, 0, Math.PI)).toThrow(RangeError);
  });
});
