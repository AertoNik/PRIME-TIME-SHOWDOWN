// Beta 2.9 FINAL POLISH — the portraits' PNG encoder, off the main thread (PortraitStudio.encodePortrait).
// A portrait arrives as an ImageBitmap of the drawn 2D canvas; it is copied 1:1 into an OffscreenCanvas and encoded as
// PNG — the same pixels the main thread's canvas.toBlob would encode (measured there: 50–70 ms a portrait, on the main
// thread, even through toBlob). Anything this browser cannot do here answers `null`: the main thread encodes it instead.

interface Job {
  id: number;
  bmp: ImageBitmap;
}

const scope = self as unknown as { onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: { id: number; blob: Blob | null }): void };

scope.onmessage = (e) => {
  const { id, bmp } = e.data;
  const answer = (blob: Blob | null) => scope.postMessage({ id, blob });
  try {
    const oc = new OffscreenCanvas(bmp.width, bmp.height);
    const g = oc.getContext('2d');
    if (!g) {
      bmp.close();
      return answer(null);
    }
    g.drawImage(bmp, 0, 0);
    bmp.close();
    oc.convertToBlob({ type: 'image/png' }).then(answer, () => answer(null));
  } catch {
    answer(null);
  }
};
