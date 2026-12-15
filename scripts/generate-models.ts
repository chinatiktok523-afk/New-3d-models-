import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import * as validator from 'gltf-validator';
import {buildCarModel} from '../src/app/three/car-builder';
import {CAR_CATALOG, CarCategory, WheelLayout} from '../src/app/three/car-catalog';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, data.length, false);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc, false);
  return chunk;
}

function encodeRgbaPng(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const compressed = deflateSync(raw, {level: 6});

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = pngChunk('IHDR', ihdr);
  const idatChunk = pngChunk('IDAT', compressed);
  const iendChunk = pngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let off = 0;
  out.set(sig, off);
  off += sig.length;
  out.set(ihdrChunk, off);
  off += ihdrChunk.length;
  out.set(idatChunk, off);
  off += idatChunk.length;
  out.set(iendChunk, off);
  return out;
}

function slicePngToExactIend(bytes: Uint8Array): Uint8Array {
  // Locate PNG IEND chunk (00 00 00 00 49 45 4E 44 AE 42 60 82) and trim any trailing 0x00 padding
  for (let i = 8; i <= bytes.length - 12; i++) {
    if (
      bytes[i] === 0 &&
      bytes[i + 1] === 0 &&
      bytes[i + 2] === 0 &&
      bytes[i + 3] === 0 &&
      bytes[i + 4] === 0x49 &&
      bytes[i + 5] === 0x45 &&
      bytes[i + 6] === 0x4e &&
      bytes[i + 7] === 0x44 &&
      bytes[i + 8] === 0xae &&
      bytes[i + 9] === 0x42 &&
      bytes[i + 10] === 0x60 &&
      bytes[i + 11] === 0x82
    ) {
      return bytes.subarray(0, i + 12);
    }
  }
  return bytes;
}

function installNodeGlTFExporterShims(): void {
  class NodeImageData {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  }

  class NodeOffscreenCanvas {
    width: number;
    height: number;
    private rgba: Uint8Array;
    private flipY = false;

    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
      this.rgba = new Uint8Array(width * height * 4);
    }

    getContext() {
      const self = this;
      return {
        translate() {},
        scale(_x: number, y: number) {
          if (y < 0) self.flipY = !self.flipY;
        },
        fillStyle: '#000000',
        fillRect() {},
        putImageData(imgData: NodeImageData) {
          const w = imgData.width;
          const h = imgData.height;
          self.width = w;
          self.height = h;
          self.rgba = new Uint8Array(w * h * 4);
          if (self.flipY) {
            const stride = w * 4;
            for (let y = 0; y < h; y++) {
              const srcRow = (h - 1 - y) * stride;
              self.rgba.set(
                imgData.data.subarray(srcRow, srcRow + stride),
                y * stride,
              );
            }
          } else {
            self.rgba.set(imgData.data);
          }
        },
      };
    }

    async convertToBlob(): Promise<Blob> {
      const png = encodeRgbaPng(this.rgba, this.width, this.height);
      return new Blob([png.buffer as ArrayBuffer], {type: 'image/png'});
    }
  }

  class NodeFileReader {
    result: ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
  }

  const g = globalThis as Record<string, unknown>;
  g['ImageData'] = NodeImageData;
  g['OffscreenCanvas'] = NodeOffscreenCanvas;
  g['FileReader'] = NodeFileReader;
}

export interface ModelManifestEntry {
  id: string;
  name: string;
  brand: string;
  year: number;
  category: CarCategory;
  wheelLayout: WheelLayout;
  defaultPaint: string;
  powerHp: number;
  topSpeedKmh: number;
  drivetrain: string;
  filename: string;
  url: string;
  repoPath: string;
  bytes: number;
}

export interface ModelManifest {
  generatedAt: string;
  totalModels: number;
  format: 'glTF 2.0 binary (.glb)';
  totalBytes: number;
  models: ModelManifestEntry[];
}

async function generateAllModels(): Promise<void> {
  installNodeGlTFExporterShims();

  const outDir = join(process.cwd(), 'public', 'models');
  mkdirSync(outDir, {recursive: true});

  const exporter = new GLTFExporter();
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const entries: ModelManifestEntry[] = [];
  let totalBytes = 0;

  for (let i = 0; i < CAR_CATALOG.length; i++) {
    const spec = CAR_CATALOG[i];
    const built = buildCarModel(
      spec,
      {
        paintHex: 'default',
        interiorId: spec.defaultInterior,
        engineId: spec.defaultEngine,
        suspensionId: spec.defaultSuspension,
      },
      false,
      1,
    );

    try {
      built.root.position.set(0, 0, 0);
      built.root.rotation.set(0, 0, 0);
      built.root.updateMatrixWorld(true);

      const rawBuffer = await exporter.parseAsync(built.root, {
        binary: true,
        onlyVisible: true,
      });
      if (!(rawBuffer instanceof ArrayBuffer)) {
        throw new Error(`Expected ArrayBuffer for ${spec.id}`);
      }

      // Normalize via gltf-transform: prune unreferenced textures & trim PNG padding
      const doc = await io.readBinary(new Uint8Array(rawBuffer));
      const root = doc.getRoot();
      for (const tex of root.listTextures()) {
        const refParents = tex.listParents().filter((p) => p !== root);
        if (refParents.length === 0) {
          tex.dispose();
        } else {
          const img = tex.getImage();
          if (img) {
            tex.setImage(slicePngToExactIend(img));
            tex.setMimeType('image/png');
          }
        }
      }

      const cleanGlb = await io.writeBinary(doc);

      const report = await validator.validateBytes(cleanGlb);
      if (report.issues.numErrors > 0 || report.issues.numWarnings > 0) {
        throw new Error(
          `Validation failed for ${spec.id}: ${JSON.stringify(report.issues.messages)}`,
        );
      }

      const filename = `${spec.id}.glb`;
      writeFileSync(join(outDir, filename), cleanGlb);
      totalBytes += cleanGlb.byteLength;

      entries.push({
        id: spec.id,
        name: spec.name,
        brand: spec.brand,
        year: spec.year,
        category: spec.category,
        wheelLayout: spec.wheelLayout,
        defaultPaint: spec.defaultPaint,
        powerHp: spec.powerHp,
        topSpeedKmh: spec.topSpeedKmh,
        drivetrain: spec.drivetrain,
        filename,
        url: `/models/${filename}`,
        repoPath: `public/models/${filename}`,
        bytes: cleanGlb.byteLength,
      });

      console.log(
        `[${i + 1}/${CAR_CATALOG.length}] ${filename} -> ${(cleanGlb.byteLength / 1024).toFixed(1)} KB (valid: 0 errors, 0 warnings)`,
      );
    } finally {
      built.dispose();
    }
  }

  const manifest: ModelManifest = {
    generatedAt: new Date().toISOString(),
    totalModels: entries.length,
    format: 'glTF 2.0 binary (.glb)',
    totalBytes,
    models: entries,
  };

  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const readmeLines = [
    '# 48 Vehicle 3D Models (.GLB)',
    '',
    `All ${entries.length} vehicle models are standard binary glTF 2.0 (\`.glb\`) files validated against Khronos glTF Validator (0 errors, 0 warnings, zero required extensions).`,
    '',
    `- Total size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB across ${entries.length} files`,
    '- Compatible with Blender, Windows 3D Viewer, macOS Preview, Unity, Godot, Unreal, and Three.js `GLTFLoader`.',
    '',
    '## Loading in Three.js',
    '```ts',
    "import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';",
    '',
    'const loader = new GLTFLoader();',
    "const gltf = await loader.loadAsync('/models/bugatti-bolide.glb');",
    'scene.add(gltf.scene);',
    '```',
    '',
    '## Included Files',
    ...entries.map(
      (e) =>
        `- \`${e.filename}\` — ${e.brand} ${e.name} (${e.year}) · ${(e.bytes / 1024).toFixed(1)} KB`,
    ),
    '',
  ];
  writeFileSync(join(outDir, 'README.md'), readmeLines.join('\n'));

  console.log(
    `\nGenerated and validated ${entries.length} .glb models in public/models/ (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total).`,
  );
}

void generateAllModels();
