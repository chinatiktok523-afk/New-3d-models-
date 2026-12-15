import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {isPlatformBrowser} from '@angular/common';
import {MatIconModule} from '@angular/material/icon';
import {
  CAR_CATALOG,
  CarCategory,
  CarSpec,
  filterCars,
} from './three/car-catalog';
import type {
  StaticModelEntry,
  StaticModelManifest,
} from './three/glb-pipeline';
import type {ShowroomSceneController} from './three/showroom-scene';

const CATEGORY_TABS: {id: 'all' | CarCategory; label: string}[] = [
  {id: 'all', label: 'All (48)'},
  {id: 'hypercars', label: 'Hypercars'},
  {id: 'italian', label: 'Italian'},
  {id: 'track', label: 'Track'},
  {id: 'jdm', label: 'JDM & Muscle'},
  {id: 'concepts', label: 'Concepts & 6x6'},
  {id: 'special', label: 'Special'},
];

const THREE_SNIPPET = `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const gltf = await loader.loadAsync('/models/bugatti-bolide.glb');
scene.add(gltf.scene);`;

@Component({
  selector: 'app-root',
  imports: [MatIconModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  private readonly canvasMount =
    viewChild<ElementRef<HTMLDivElement>>('canvasMount');
  private readonly glbFileInput =
    viewChild<ElementRef<HTMLInputElement>>('glbFileInput');

  private sceneController: ShowroomSceneController | null = null;
  private isBrowser = false;

  readonly dockCollapsed = signal(false);
  readonly inspectParts = signal(false);
  readonly turntableSpin = signal(false);
  readonly showGithubModal = signal(false);
  readonly copiedSnippet = signal(false);
  readonly contextLost = signal(false);
  readonly isDraggingFile = signal(false);

  readonly activeCategory = signal<'all' | CarCategory>('all');
  readonly searchQuery = signal('');

  readonly selectedCar = signal<CarSpec>(CAR_CATALOG[0]);
  readonly customImportedLabel = signal<string | null>(null);

  readonly manifest = signal<StaticModelManifest | null>(null);
  readonly exportBusy = signal(false);
  readonly batchProgress = signal<{done: number; total: number; label: string} | null>(
    null,
  );
  readonly statusMessage = signal<string | null>(null);

  readonly categories = CATEGORY_TABS;
  readonly threeSnippet = THREE_SNIPPET;

  readonly manifestById = computed(() => {
    const map = new Map<string, StaticModelEntry>();
    const m = this.manifest();
    if (m) {
      for (const entry of m.models) {
        map.set(entry.id, entry);
      }
    }
    return map;
  });

  readonly filteredCars = computed(() =>
    filterCars(this.activeCategory(), this.searchQuery()),
  );

  readonly selectedManifestEntry = computed(
    () => this.manifestById().get(this.selectedCar().id) ?? null,
  );

  readonly selectedModelFilename = computed(
    () => `${this.selectedCar().id}.glb`,
  );

  readonly selectedModelUrl = computed(
    () => `/models/${this.selectedCar().id}.glb`,
  );

  readonly selectedModelSizeLabel = computed(() => {
    const entry = this.selectedManifestEntry();
    if (!entry) return 'glTF 2.0 .GLB';
    return `${(entry.bytes / 1024).toFixed(1)} KB`;
  });

  readonly totalArchiveMbLabel = computed(() => {
    const m = this.manifest();
    if (!m) return '11.9 MB';
    return `${(m.totalBytes / (1024 * 1024)).toFixed(2)} MB`;
  });

  readonly wheelLayoutLabel = computed(() =>
    this.selectedCar().wheelLayout === '4w' ? '4W' : '6W',
  );

  constructor() {
    this.isBrowser = isPlatformBrowser(this.platformId);

    effect(() => {
      const car = this.selectedCar();
      if (this.isBrowser && typeof document !== 'undefined') {
        document.body.dataset['state'] = 'library';
        document.body.dataset['model'] = `${car.id}.glb`;
      }
    });

    afterNextRender(() => {
      void this.fetchManifest();

      const mountEl = this.canvasMount()?.nativeElement;
      if (!mountEl) return;

      const initialCar = this.selectedCar();
      let disposed = false;

      void import('./three/showroom-scene').then(
        ({ShowroomSceneController: SceneCtrl}) => {
          if (disposed) return;
          this.sceneController = new SceneCtrl(
            mountEl,
            initialCar,
            (lost) => {
              this.contextLost.set(lost);
            },
            (errMsg) => {
              if (errMsg) {
                this.statusMessage.set(errMsg);
              }
            },
          );
        },
      );

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'Escape' && this.showGithubModal()) {
          this.showGithubModal.set(false);
        }
      };
      const handleDragOver = (e: DragEvent) => {
        e.preventDefault();
        this.isDraggingFile.set(true);
      };
      const handleDragLeave = (e: DragEvent) => {
        if (e.relatedTarget === null) {
          this.isDraggingFile.set(false);
        }
      };
      const handleDrop = (e: DragEvent) => {
        e.preventDefault();
        this.isDraggingFile.set(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          void this.importGlbFile(file);
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('dragover', handleDragOver);
      window.addEventListener('dragleave', handleDragLeave);
      window.addEventListener('drop', handleDrop);

      this.destroyRef.onDestroy(() => {
        disposed = true;
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('dragover', handleDragOver);
        window.removeEventListener('dragleave', handleDragLeave);
        window.removeEventListener('drop', handleDrop);
        this.sceneController?.dispose();
        this.sceneController = null;
      });
    });
  }

  private async fetchManifest(): Promise<void> {
    try {
      const res = await fetch('/models/manifest.json');
      if (res.ok) {
        const data = (await res.json()) as StaticModelManifest;
        this.manifest.set(data);
      }
    } catch {
      // Fallback labels handle offline manifest gracefully
    }
  }

  modelSizeLabel(carId: string): string {
    const entry = this.manifestById().get(carId);
    if (!entry) return '.GLB';
    return `${(entry.bytes / 1024).toFixed(1)} KB`;
  }

  modelFilename(carId: string): string {
    return `${carId}.glb`;
  }

  modelUrl(carId: string): string {
    return `/models/${carId}.glb`;
  }

  setCategory(cat: 'all' | CarCategory): void {
    this.activeCategory.set(cat);
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.searchQuery.set(input?.value ?? '');
  }

  toggleDockCollapsed(event?: Event): void {
    this.blurTarget(event);
    this.dockCollapsed.update((v) => !v);
  }

  toggleInspectParts(event?: Event): void {
    this.blurTarget(event);
    const next = !this.inspectParts();
    this.inspectParts.set(next);
    this.sceneController?.setInspectParts(next);
  }

  toggleTurntable(event?: Event): void {
    this.blurTarget(event);
    const next = !this.turntableSpin();
    this.turntableSpin.set(next);
    this.sceneController?.setTurntableSpin(next);
  }

  resetCamera(event?: Event): void {
    this.blurTarget(event);
    this.sceneController?.resetCamera();
  }

  openGithubModal(event?: Event): void {
    this.blurTarget(event);
    this.copiedSnippet.set(false);
    this.showGithubModal.set(true);
  }

  closeGithubModal(event?: Event): void {
    this.blurTarget(event);
    this.showGithubModal.set(false);
  }

  async copyThreeSnippet(event?: Event): Promise<void> {
    this.blurTarget(event);
    if (!this.isBrowser || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(this.threeSnippet);
      this.copiedSnippet.set(true);
    } catch {
      this.copiedSnippet.set(false);
    }
  }

  selectCar(car: CarSpec): void {
    this.customImportedLabel.set(null);
    this.selectedCar.set(car);
    void this.sceneController?.loadStaticGlbCar(car);
  }

  triggerImportGlb(event?: Event): void {
    this.blurTarget(event);
    this.glbFileInput()?.nativeElement.click();
  }

  onGlbFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file) {
      void this.importGlbFile(file);
    }
    if (input) {
      input.value = '';
    }
  }

  private async importGlbFile(file: File): Promise<void> {
    if (!this.sceneController) return;
    const low = file.name.toLowerCase();
    if (!low.endsWith('.glb') && !low.endsWith('.gltf')) {
      this.statusMessage.set('Select a .glb or .gltf 3D vehicle file.');
      return;
    }

    try {
      this.statusMessage.set(`Loading ${file.name}...`);
      const {loadExternalGlbFile} = await import('./three/glb-pipeline');
      const model = await loadExternalGlbFile(file, false);
      const cleanTitle = file.name.replace(/\.(glb|gltf)$/i, '');
      const importedSpec: CarSpec = {
        ...this.selectedCar(),
        id: 'imported-glb',
        name: cleanTitle,
        brand: 'Imported .GLB',
        year: 2026,
      };
      this.customImportedLabel.set(file.name);
      this.selectedCar.set(importedSpec);
      this.sceneController.attachCustomBuild(model, importedSpec);
      this.statusMessage.set(`Loaded ${file.name}.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to parse GLB.';
      this.statusMessage.set(msg);
    }
  }

  async downloadAll48Zip(event?: Event): Promise<void> {
    this.blurTarget(event);
    if (this.exportBusy()) return;
    this.exportBusy.set(true);

    const entries: StaticModelEntry[] =
      this.manifest()?.models ??
      CAR_CATALOG.map((car) => ({
        id: car.id,
        name: car.name,
        brand: car.brand,
        year: car.year,
        category: car.category,
        wheelLayout: car.wheelLayout,
        defaultPaint: car.defaultPaint,
        powerHp: car.powerHp,
        topSpeedKmh: car.topSpeedKmh,
        drivetrain: car.drivetrain,
        filename: `${car.id}.glb`,
        url: `/models/${car.id}.glb`,
        repoPath: `public/models/${car.id}.glb`,
        bytes: 0,
      }));

    this.batchProgress.set({
      done: 0,
      total: entries.length,
      label: 'Bundling 48 .glb files...',
    });

    try {
      const {downloadAllStaticGlbZip, triggerBlobDownload} = await import(
        './three/glb-pipeline'
      );
      const result = await downloadAllStaticGlbZip(
        entries,
        (done, total, currentName) => {
          this.batchProgress.set({done, total, label: currentName});
        },
      );
      triggerBlobDownload(result.blob, 'apex-atelier-48-vehicle-glb-models.zip');
      const mb = (result.totalBytes / (1024 * 1024)).toFixed(2);
      this.statusMessage.set(
        `Downloaded all 48 vehicle .GLB files + manifest.json (${mb} MB ZIP).`,
      );
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Batch ZIP download failed.';
      this.statusMessage.set(msg);
    } finally {
      this.batchProgress.set(null);
      this.exportBusy.set(false);
    }
  }

  private blurTarget(event?: Event): void {
    if (event?.currentTarget instanceof HTMLElement) {
      event.currentTarget.blur();
    }
  }
}
