import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import { defaultInput } from './FighterAnimator';
import type { ModelCache } from './ModelCache';
import type { Renderer } from './Renderer';

/**
 * Renders head-and-shoulders portraits of each fighter with the main WebGL
 * context and copies them into PNG images for the HTML UI.
 * Alpha 1.8.8: `bust` frames a little wider (hair and upper body) for the PRIME SHOP cards.
 *
 * Beta 2.9 FINAL POLISH: drawing and encoding are separate steps. Drawing a portrait takes 3–9 ms once the look's rig
 * exists; the PNG encoding took 50–140 ms a portrait on the main thread (PRIME SHOP's first opening: 9 of them + 8 rigs
 * built = a 1.1–2.9 s freeze) — and canvas.toBlob, measured, still encodes there (50–70 ms). `encodePortrait` hands the
 * drawn canvas to a worker (portraitEncoder.worker.ts: OffscreenCanvas → the same PNG) and gets an object URL back; a
 * browser without that (no OffscreenCanvas / worker, an error, no answer) encodes on the main thread as before.
 * `renderPortraits` (synchronous data URLs) stays for what needs a picture at once.
 */
export function drawPortraits(r: Renderer, models: ModelCache, looks: string[], bust = false): Record<string, HTMLCanvasElement> {
  const out: Record<string, HTMLCanvasElement> = {};
  const gl = r.renderer;
  const canvas = gl.domElement;
  const size = Math.min(256, canvas.width, canvas.height);
  if (size < 64) return out;
  const pr = gl.getPixelRatio();
  const css = size / pr;

  const scene = new Scene();
  scene.add(new HemisphereLight(0xb0c4ff, 0x40205a, 1.6));
  const key = new DirectionalLight(0xfff2e0, 2.6);
  key.position.set(-2, 3, 4);
  scene.add(key);
  const rim = new DirectionalLight(0x7af0ff, 2.2);
  rim.position.set(3, 2, -3);
  scene.add(rim);
  const cam = new PerspectiveCamera(26, 1, 0.1, 30);

  const prevClear = new Color();
  gl.getClearColor(prevClear);
  const prevAlpha = gl.getClearAlpha();
  const prevAutoClear = gl.autoClear;
  const shadowsWere = gl.shadowMap.enabled;
  gl.shadowMap.enabled = false;

  for (const look of looks) {
    // 1.9.4: the usual copy may be standing in a fight right now (a portrait drawn on first use by the HUD): the
    // studio then poses its own copy — never resets, moves or turns a fighter on stage
    const usual = models.get(look);
    const m = usual.rig.root.parent ? models.get(look, 'studio') : usual;
    const rig = m.rig;
    const parent = rig.root.parent;
    const prevPos = rig.root.position.clone();
    const prevVis = rig.root.visible;
    scene.add(rig.root);
    rig.root.visible = true;
    m.anim.reset(0.4);
    const inp = defaultInput();
    inp.facing = 0.4;
    for (let i = 0; i < 4; i++) m.anim.update(0.016, inp);
    rig.root.position.set(0, 0, 0);
    rig.root.updateMatrixWorld(true);
    const d = rig.dims;
    const headY = d.hipY + d.spineY + d.neckY + d.headR * 0.75 * (rig.look.headScale ?? 1);
    if (bust) {
      cam.position.set(0.5, headY + 0.15, 3.9);
      cam.lookAt(0, headY - 0.14, 0);
    } else {
      cam.position.set(0.35, headY + 0.05, 2.35);
      cam.lookAt(0, headY - 0.18, 0);
    }
    cam.updateProjectionMatrix();

    gl.setRenderTarget(null);
    gl.setScissorTest(true);
    gl.setViewport(0, 0, css, css);
    gl.setScissor(0, 0, css, css);
    gl.setClearColor(0x000000, 0);
    gl.autoClear = false;
    gl.clear(true, true, true);
    gl.render(scene, cam);
    const c2 = document.createElement('canvas');
    c2.width = c2.height = size;
    c2.getContext('2d')!.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
    out[look] = c2;

    scene.remove(rig.root);
    if (parent) parent.add(rig.root);
    rig.root.position.copy(prevPos);
    rig.root.visible = prevVis;
  }

  gl.setScissorTest(false);
  gl.setViewport(0, 0, canvas.width / pr, canvas.height / pr);
  gl.setClearColor(prevClear, prevAlpha);
  gl.autoClear = prevAutoClear;
  gl.shadowMap.enabled = shadowsWere;
  return out;
}

/** PNG data URLs at once (encoded on the main thread). */
export function renderPortraits(r: Renderer, models: ModelCache, looks: string[], bust = false): Record<string, string> {
  const out: Record<string, string> = {};
  const drawn = drawPortraits(r, models, looks, bust);
  for (const look in drawn) {
    out[look] = drawn[look].toDataURL('image/png');
    drawn[look].width = drawn[look].height = 0;
  }
  return out;
}

/** The main thread's encoding: canvas.toBlob (a data URL if the browser has no blob). */
function encodeHere(c: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve) => {
    const done = (url: string) => {
      c.width = c.height = 0;
      resolve(url);
    };
    try {
      c.toBlob((b) => done(b ? URL.createObjectURL(b) : c.toDataURL('image/png')), 'image/png');
    } catch {
      done(c.toDataURL('image/png'));
    }
  });
}

// the worker encoder: started on the first portrait; `null` once it proved unusable (every later one is encoded here)
let encoder: Worker | null | undefined;
let nextJob = 0;
const answers = new Map<number, (b: Blob | null) => void>();
function workerEncoder(): Worker | null {
  if (encoder !== undefined) return encoder;
  encoder = null;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  if (!('convertToBlob' in OffscreenCanvas.prototype)) return null;
  try {
    const w = new Worker(new URL('./portraitEncoder.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; blob: Blob | null }>) => {
      const f = answers.get(e.data.id);
      answers.delete(e.data.id);
      f?.(e.data.blob);
    };
    w.onerror = () => giveUp(w);
    encoder = w;
  } catch {
    encoder = null;
  }
  return encoder;
}

/** The worker cannot encode here (failed to start, an error, no PNG): it is stopped, its waiting portraits encoded here. */
function giveUp(w: Worker): void {
  if (encoder === w) encoder = null;
  w.terminate();
  for (const f of answers.values()) f(null);
  answers.clear();
}

/** One drawn portrait as the same PNG (an object URL): encoded by the worker, or here when it cannot. */
export async function encodePortrait(c: HTMLCanvasElement): Promise<string> {
  const w = workerEncoder();
  if (w) {
    try {
      const bmp = await createImageBitmap(c);
      const blob = await new Promise<Blob | null>((resolve) => {
        const id = ++nextJob;
        // (a worker that never answers: this one is encoded here after 5 s)
        const late = setTimeout(() => {
          answers.delete(id);
          resolve(null);
        }, 5000);
        answers.set(id, (b) => {
          clearTimeout(late);
          resolve(b);
        });
        w.postMessage({ id, bmp }, [bmp]);
      });
      if (blob) {
        c.width = c.height = 0;
        return URL.createObjectURL(blob);
      }
      giveUp(w);
    } catch {
      /* encoded here, below */
    }
  }
  return encodeHere(c);
}

/** `renderPortraits`, the encoding done by encodePortrait (all of them at once). */
export async function renderPortraitsAsync(r: Renderer, models: ModelCache, looks: string[], bust = false): Promise<Record<string, string>> {
  const drawn = drawPortraits(r, models, looks, bust);
  const urls = await Promise.all(Object.keys(drawn).map((look) => encodePortrait(drawn[look]).then((url) => [look, url] as const)));
  return Object.fromEntries(urls);
}
