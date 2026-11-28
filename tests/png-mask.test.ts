import { expect, test } from "bun:test";
import { encode } from "fast-png";
import { getMaskFromPng } from "../lib/png-mask";

test("extracts mask from 1-channel grayscale PNG without smearing adjacent pixels", () => {
  const pngBytes = encode({
    width: 3,
    height: 1,
    depth: 8,
    channels: 1,
    data: new Uint8Array([0, 0, 255]),
  });

  expect([...getMaskFromPng(pngBytes)]).toEqual([0, 0, 1]);
});

test("extracts mask from 2-channel grayscale+alpha PNG respecting alpha and black pixels", () => {
  const pngBytes = encode({
    width: 3,
    height: 1,
    depth: 8,
    channels: 2,
    data: new Uint8Array([255, 0, 255, 255, 0, 255]),
  });

  expect([...getMaskFromPng(pngBytes)]).toEqual([0, 1, 0]);
});
