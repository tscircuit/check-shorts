import { convertIndexedToRgb, decode } from "fast-png";

export const getMaskFromPng = (pngBytes: Uint8Array): Uint8Array => {
  const png = decode(pngBytes);
  const mask = new Uint8Array(png.width * png.height);

  if (png.depth !== 8) return mask;

  const samples = png.palette ? convertIndexedToRgb(png) : png.data;
  const channels = png.palette ? (png.palette[0]?.length ?? 3) : png.channels;

  for (let pixelIndex = 0; pixelIndex < mask.length; pixelIndex++) {
    const sourceIndex = pixelIndex * channels;
    const red = Number(samples[sourceIndex] ?? 0);
    const green = channels >= 3 ? Number(samples[sourceIndex + 1] ?? 0) : red;
    const blue = channels >= 3 ? Number(samples[sourceIndex + 2] ?? 0) : red;
    const alpha =
      channels === 4
        ? Number(samples[sourceIndex + 3] ?? 0)
        : channels === 2
          ? Number(samples[sourceIndex + 1] ?? 0)
          : 255;

    if (alpha > 127 && red + green + blue > 0) {
      mask[pixelIndex] = 1;
    }
  }

  return mask;
};
