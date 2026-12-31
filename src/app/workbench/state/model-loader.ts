import { Service, computed, inject, signal } from '@angular/core';
import { LoadingManager } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { BikeCatalog } from '../../data/catalog';
import { runQueue } from '../../data/run-queue';
import { SceneRegistry } from './scene-registry';

/** Files fetched at once. */
const CONCURRENCY = 3;

/** One file's load state. */
interface FileState {
  readonly url: string;
  bytes: number;
  total: number;
  status: 'queued' | 'loading' | 'done' | 'failed';
  /** `performance.now()` when the request went out and when the file was parsed; NaN until then. */
  startedAt: number;
  endedAt: number;
}

/** How long the files took, for the debug stats window. */
export interface LoadTimings {
  /** Each finished file: its URL, fetch-and-parse time and size. */
  readonly files: readonly { readonly file: string; readonly ms: number; readonly bytes: number }[];
  /** From the first request to the last file finished; `null` until one has finished. */
  readonly totalMs: number | null;
}

/** Loading progress, for the status strip. */
export interface LoadProgress {
  readonly filesDone: number;
  readonly filesTotal: number;
  readonly bytesDone: number;
  /** Sum of the sizes the server announced; 0 when it announced none. */
  readonly bytesTotal: number;
  readonly failed: readonly string[];
  readonly busy: boolean;
}

/** A shared GLTF loader with the meshopt decoder (the export is meshopt-compressed). */
export function createGltfLoader(): GLTFLoader {
  return new GLTFLoader(new LoadingManager()).setMeshoptDecoder(MeshoptDecoder);
}

/**
 * Streams the assembly files, a few at a time, with byte progress, and hands each
 * parsed file to the batches. Files already loaded (or loading) are not fetched again.
 */
@Service()
export class ModelLoader {
  private readonly registry = inject(SceneRegistry);
  private readonly loader = createGltfLoader();
  private readonly files = new Map<string, FileState>();
  private readonly tick = signal(0);

  /** Progress over every file asked for so far. */
  readonly progress = computed<LoadProgress>(() => {
    this.tick();
    let filesDone = 0;
    let bytesDone = 0;
    let bytesTotal = 0;
    const failed: string[] = [];
    for (const f of this.files.values()) {
      if (f.status === 'done' || f.status === 'failed') filesDone += 1;
      if (f.status === 'failed') failed.push(f.url);
      bytesDone += f.bytes;
      bytesTotal += f.total;
    }
    return { filesDone, filesTotal: this.files.size, bytesDone, bytesTotal, failed, busy: filesDone < this.files.size };
  });

  /** Load times of the finished files (read on demand; not a signal). */
  timings(): LoadTimings {
    const files: { file: string; ms: number; bytes: number }[] = [];
    let first = Number.POSITIVE_INFINITY;
    let last = Number.NEGATIVE_INFINITY;
    for (const f of this.files.values()) {
      if (Number.isFinite(f.startedAt)) first = Math.min(first, f.startedAt);
      if (f.status !== 'done') continue;
      files.push({ file: f.url, ms: f.endedAt - f.startedAt, bytes: f.bytes });
      last = Math.max(last, f.endedAt);
    }
    return { files, totalMs: files.length ? last - first : null };
  }

  /**
   * Loads every assembly file, smallest assemblies first so the frame appears early.
   * @param catalog The bike.
   */
  async ensure(catalog: BikeCatalog): Promise<void> {
    const wanted = [...catalog.assemblies]
      .sort((a, b) => a.triangles - b.triangles)
      .flatMap((a) => a.files)
      .map((file) => `${catalog.base}${file}`)
      .filter((url) => !this.files.has(url));
    if (wanted.length === 0) return;
    for (const url of wanted) this.files.set(url, { url, bytes: 0, total: 0, status: 'queued', startedAt: Number.NaN, endedAt: Number.NaN });
    this.tick.update((t) => t + 1);
    await runQueue(wanted, CONCURRENCY, async (url) => {
      const state = this.files.get(url);
      if (!state) return;
      try {
        state.status = 'loading';
        state.startedAt = performance.now();
        const buffer = await this.fetchWithProgress(state);
        const gltf: GLTF = await this.loader.parseAsync(buffer, url.slice(0, url.lastIndexOf('/') + 1));
        this.registry.parts.add(gltf);
        state.status = 'done';
        state.endedAt = performance.now();
        this.registry.geometryAdded();
      } catch (error: unknown) {
        state.status = 'failed';
        console.error(`Could not load ${url}`, error);
      } finally {
        this.tick.update((t) => t + 1);
      }
    });
  }

  /** Fetches a file, updating its byte count as chunks arrive. */
  private async fetchWithProgress(state: FileState): Promise<ArrayBuffer> {
    const response = await fetch(state.url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.total = Number(response.headers.get('content-length')) || 0;
    if (!response.body) {
      const buffer = await response.arrayBuffer();
      state.bytes = buffer.byteLength;
      return buffer;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastTick = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      state.bytes = received;
      const now = performance.now();
      if (now - lastTick > 100) {
        lastTick = now;
        this.tick.update((t) => t + 1);
      }
    }
    const out = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    if (state.total === 0) state.total = received;
    return out.buffer;
  }
}
