import {
  cju,
  getBoundsOfPcbElements,
  getBoardBounds as getPcbBoardBounds,
} from "@tscircuit/circuit-json-util";
import type { Bounds } from "@tscircuit/math-utils";
import type { AnyCircuitElement } from "circuit-json";

const BOARDLESS_BOUNDS_PADDING_MM = 1;

export const getBoardBounds = (circuitJson: AnyCircuitElement[]): Bounds => {
  const boards = cju(circuitJson).pcb_board.list();

  if (boards.length === 1 && boards[0]) {
    return getPcbBoardBounds(boards[0]);
  }

  if (boards.length > 1) {
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const board of boards) {
      const boardBounds = getPcbBoardBounds(board);
      if (
        !Number.isFinite(boardBounds.minX) ||
        !Number.isFinite(boardBounds.maxX) ||
        !Number.isFinite(boardBounds.minY) ||
        !Number.isFinite(boardBounds.maxY)
      ) {
        continue;
      }
      minX = Math.min(minX, boardBounds.minX);
      maxX = Math.max(maxX, boardBounds.maxX);
      minY = Math.min(minY, boardBounds.minY);
      maxY = Math.max(maxY, boardBounds.maxY);
    }
    if (
      Number.isFinite(minX) &&
      Number.isFinite(maxX) &&
      Number.isFinite(minY) &&
      Number.isFinite(maxY)
    ) {
      return { minX, maxX, minY, maxY };
    }
  }

  const elementBounds = getBoundsOfPcbElements(circuitJson);
  if (
    Number.isFinite(elementBounds.minX) &&
    Number.isFinite(elementBounds.maxX) &&
    Number.isFinite(elementBounds.minY) &&
    Number.isFinite(elementBounds.maxY)
  ) {
    return {
      minX: elementBounds.minX - BOARDLESS_BOUNDS_PADDING_MM,
      maxX: elementBounds.maxX + BOARDLESS_BOUNDS_PADDING_MM,
      minY: elementBounds.minY - BOARDLESS_BOUNDS_PADDING_MM,
      maxY: elementBounds.maxY + BOARDLESS_BOUNDS_PADDING_MM,
    };
  }

  return { minX: -10, maxX: 10, minY: -10, maxY: 10 };
};

export const getRealPointFromPixel = ({
  x,
  y,
  bounds,
  width,
  height,
}: {
  x: number;
  y: number;
  bounds: Bounds;
  width: number;
  height: number;
}): { x: number; y: number } => {
  const realWidth = bounds.maxX - bounds.minX;
  const realHeight = bounds.maxY - bounds.minY;
  const scale = Math.min(width / realWidth, height / realHeight);
  const offsetX = (width - realWidth * scale) / 2;
  const offsetY = (height - realHeight * scale) / 2;

  return {
    x: bounds.minX + (x - offsetX) / scale,
    y: bounds.maxY - (y - offsetY) / scale,
  };
};

export const getPixelPointFromReal = ({
  x,
  y,
  bounds,
  width,
  height,
}: {
  x: number;
  y: number;
  bounds: Bounds;
  width: number;
  height: number;
}): { x: number; y: number; scale: number } => {
  const realWidth = bounds.maxX - bounds.minX;
  const realHeight = bounds.maxY - bounds.minY;
  const scale = Math.min(width / realWidth, height / realHeight);
  const offsetX = (width - realWidth * scale) / 2;
  const offsetY = (height - realHeight * scale) / 2;

  return {
    x: (x - bounds.minX) * scale + offsetX,
    y: (bounds.maxY - y) * scale + offsetY,
    scale,
  };
};
