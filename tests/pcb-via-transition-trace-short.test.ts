import { expect, test } from "bun:test";
import type { AnyCircuitElement } from "circuit-json";
import { findBitmapShorts } from "../lib";

test("detects shorts on trace segments entering and leaving route vias", async () => {
  const circuit: AnyCircuitElement[] = [
    {
      type: "pcb_board",
      pcb_board_id: "pcb_board_0",
      center: { x: 0, y: 0 },
      width: 10,
      height: 10,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
    {
      type: "pcb_trace",
      pcb_trace_id: "pcb_trace_net_a",
      route: [
        { route_type: "wire", x: -3, y: 0, width: 0.4, layer: "top" },
        {
          route_type: "via",
          x: 1,
          y: 0,
          from_layer: "top",
          to_layer: "bottom",
        },
        { route_type: "wire", x: 1, y: 3, width: 0.4, layer: "bottom" },
      ],
    },
    {
      type: "pcb_trace",
      pcb_trace_id: "pcb_trace_net_b",
      route: [
        { route_type: "wire", x: 0, y: -2, width: 0.4, layer: "top" },
        { route_type: "wire", x: 0, y: 2, width: 0.4, layer: "top" },
        {
          route_type: "via",
          x: 0,
          y: 2,
          from_layer: "top",
          to_layer: "bottom",
        },
        { route_type: "wire", x: 3, y: 2, width: 0.4, layer: "bottom" },
      ],
    },
  ];

  const topShorts = await findBitmapShorts(circuit, {
    mode: "pcb",
    layer: "top",
    width: 200,
    height: 200,
  });
  expect(topShorts).toHaveLength(1);
  expect(topShorts[0]!.center.x).toBeCloseTo(0, 0);
  expect(topShorts[0]!.center.y).toBeCloseTo(0, 0);

  const bottomShorts = await findBitmapShorts(circuit, {
    mode: "pcb",
    layer: "bottom",
    width: 200,
    height: 200,
  });
  expect(bottomShorts).toHaveLength(1);
  expect(bottomShorts[0]!.center.x).toBeCloseTo(1, 0);
  expect(bottomShorts[0]!.center.y).toBeCloseTo(2, 0);
});
