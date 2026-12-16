import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";
import { createCanvas } from "canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const require = createRequire(import.meta.url);
const assets = dirname(require.resolve("pdfjs-dist/package.json"));
const synthetic = createCanvas(300, 160, "pdf");
const ctx = synthetic.getContext("2d");
ctx.fillStyle = "white";
ctx.fillRect(0, 0, 300, 160);
ctx.fillStyle = "black";
ctx.font = "24px sans-serif";
ctx.fillText("QA ONLY - FICTITIOUS", 12, 45);
ctx.fillRect(12, 75, 120, 35);

const loading = getDocument({
  data: new Uint8Array(synthetic.toBuffer("application/pdf")),
  useWorkerFetch: false,
  standardFontDataUrl: join(assets, "standard_fonts").split(sep).join("/") + "/",
  cMapUrl: join(assets, "cmaps").split(sep).join("/") + "/",
  cMapPacked: true,
  wasmUrl: join(assets, "wasm").split(sep).join("/") + "/",
});
try {
  const pdf = await loading.promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  const { canvas, context } = pdf.canvasFactory.create(viewport.width, viewport.height);
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  assert.ok(canvas.toBuffer("image/png").length > 500);
  assert.deepEqual([...context.getImageData(25, 87, 1, 1).data], [0, 0, 0, 255]);
  console.log("PDF runtime: worker, native canvas, PDF rendering and PNG encoding OK.");
} finally {
  await loading.destroy();
}
