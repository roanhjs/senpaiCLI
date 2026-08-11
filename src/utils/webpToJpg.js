import sharp from "sharp";

// --- configuración global ---

sharp.cache(false);
sharp.concurrency(0);
sharp.simd(true);
const MAX_INPUT_PIXELS = 40000 * 40000;

export async function webpToJpg({ buffer }) {
  if (!buffer || buffer.length === 0) {
    console.error("webpToJpg: buffer vacío o inválido");
    return null;
  }

  try {
    const jpgBuffer = await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "truncated",
    })
      .rotate()
      .jpeg({
        quality: 85,
        mozjpeg: true,
        chromaSubsampling: "4:2:0",
      })
      .toBuffer();

    return jpgBuffer;
  } catch (error) {
    console.error("Error convirtiendo WebP a JPG:", error.message);
    return null;
  }
}
