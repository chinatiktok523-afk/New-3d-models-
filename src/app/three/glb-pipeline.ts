import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import JSZip from 'jszip';
import {CarCategory, WheelLayout} from './car-catalog';

export interface StaticModelEntry {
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

export interface StaticModelManifest {
  generatedAt: string;
  totalModels: number;
  format: string;
  totalBytes: number;
  models: StaticModelEntry[];
}

export interface LoadedVehicleModel {
  root: THREE.Group;
  bodyShellGroup: THREE.Object3D;
  dispose: () => void;
}

function normalizeAndRigLoadedModel(
  model: THREE.Group,
  label: string,
  isSoftwareGl: boolean,
): LoadedVehicleModel {
  const root = new THREE.Group();
  root.name = label;

  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  if (maxDim > 7.5 || maxDim < 2.0) {
    const scale = 4.6 / maxDim;
    model.scale.multiplyScalar(scale);
  }

  model.updateMatrixWorld(true);
  const normBox = new THREE.Box3().setFromObject(model);
  const center = normBox.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= normBox.min.y;

  let bodyShellGroup: THREE.Object3D | null = null;

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
    }
    if (obj.name.toLowerCase() === 'body_shell') {
      bodyShellGroup = obj;
    }
  });

  root.add(model);

  const dispose = () => {
    model.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  };

  return {
    root,
    bodyShellGroup: bodyShellGroup ?? model,
    dispose,
  };
}

export async function loadStaticGlbFromUrl(
  url: string,
  modelId: string,
  isSoftwareGl = false,
): Promise<LoadedVehicleModel> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url);
  return normalizeAndRigLoadedModel(gltf.scene, `vehicle_${modelId}`, isSoftwareGl);
}

export async function loadExternalGlbFile(
  file: File,
  isSoftwareGl = false,
): Promise<LoadedVehicleModel> {
  const buffer = await file.arrayBuffer();
  const loader = new GLTFLoader();

  const gltf = await new Promise<{scene: THREE.Group}>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });

  return normalizeAndRigLoadedModel(
    gltf.scene,
    `imported_${file.name}`,
    isSoftwareGl,
  );
}

export async function downloadAllStaticGlbZip(
  entries: StaticModelEntry[],
  onProgress: (done: number, total: number, currentName: string) => void,
): Promise<{blob: Blob; totalBytes: number}> {
  const zip = new JSZip();
  let totalBytes = 0;
  let completed = 0;

  const batchSize = 8;
  for (let i = 0; i < entries.length; i += batchSize) {
    const chunk = entries.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (entry) => {
        const res = await fetch(entry.url);
        if (!res.ok) {
          throw new Error(`Failed to fetch ${entry.url} (${res.status})`);
        }
        const buf = await res.arrayBuffer();
        totalBytes += buf.byteLength;
        zip.file(`models/${entry.filename}`, buf);
        completed += 1;
        onProgress(completed, entries.length, entry.filename);
      }),
    );
  }

  const [manifestRes, readmeRes] = await Promise.all([
    fetch('/models/manifest.json'),
    fetch('/models/README.md'),
  ]);
  if (manifestRes.ok) {
    zip.file('models/manifest.json', await manifestRes.text());
  }
  if (readmeRes.ok) {
    zip.file('models/README.md', await readmeRes.text());
  }

  onProgress(entries.length, entries.length, 'Creating ZIP archive...');
  const blob = await zip.generateAsync({type: 'blob'});
  return {blob, totalBytes};
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
