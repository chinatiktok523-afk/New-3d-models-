import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {CarSpec} from './car-catalog';
import {LoadedVehicleModel, loadStaticGlbFromUrl} from './glb-pipeline';
import {getContactShadowTexture} from './procedural-textures';

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ShowroomSceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly isSoftwareGl: boolean;

  private readonly showroomGroup = new THREE.Group();
  private readonly carWrapper = new THREE.Group();
  private readonly contactShadowMesh: THREE.Mesh;

  private currentModel: LoadedVehicleModel | null = null;
  private inspectParts = false;
  private turntableSpin = false;
  private contextLost = false;
  private loadSequence = 0;

  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private inspectLift = 0;
  private turntableAngle = 0.54;

  private resizeObserver: ResizeObserver | null = null;
  private readonly onContextStatus: (lost: boolean) => void;
  private readonly onModelStatus?: (msg: string | null) => void;

  constructor(
    container: HTMLElement,
    initialSpec: CarSpec,
    onContextStatus: (lost: boolean) => void,
    onModelStatus?: (msg: string | null) => void,
  ) {
    this.container = container;
    this.onContextStatus = onContextStatus;
    this.onModelStatus = onModelStatus;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'three-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0d13);
    this.scene.fog = new THREE.FogExp2(0x0b0d13, 0.0055);

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 220);
    this.camera.position.set(4.35, 1.88, 5.15);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x242936, 0.96);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    keyLight.position.set(8, 12, 7);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 45;
      keyLight.shadow.camera.left = -12;
      keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc7d2fe, 0.95);
    rimLight.position.set(-7, 6, -8);
    this.scene.add(rimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xffffff, 2.6, 6, 2.5);
      softbox.position.set(0, 4.4, 0);
      softbox.lookAt(0, 0, 0);
      this.scene.add(softbox);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 12;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.target.set(0, 0.45, 0);
    this.controls.update();
    this.controls.addEventListener('change', () => {
      this.requestOnDemandRender();
    });

    this.buildShowroomStage();
    this.scene.add(this.showroomGroup);

    const shadowGeo = new THREE.CircleGeometry(2.85, 32);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadowMesh.position.y = 0.015;
    this.carWrapper.add(this.contactShadowMesh);
    this.carWrapper.rotation.y = this.turntableAngle;
    this.scene.add(this.carWrapper);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.renderer.render(this.scene, this.camera);
    void this.loadStaticGlbCar(initialSpec);
  }

  private buildShowroomStage(): void {
    const floorGeo = new THREE.CircleGeometry(65, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x151923,
      roughness: 0.38,
      metalness: 0.42,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.showroomGroup.add(floor);

    const plinthGeo = new THREE.CylinderGeometry(3.35, 3.55, 0.08, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x272d3b,
      roughness: 0.28,
      metalness: 0.65,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    this.showroomGroup.add(plinth);

    const outerRingGeo = new THREE.RingGeometry(4.65, 4.72, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.65,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.008;
    this.showroomGroup.add(outerRing);

    const ringGeo = new THREE.TorusGeometry(3.42, 0.022, 10, 64);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.005;
    this.showroomGroup.add(ring);

    const pillarGeo = new THREE.BoxGeometry(0.18, 4.5, 0.18);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1f2430,
      roughness: 0.4,
      metalness: 0.6,
    });
    const stripGeo = new THREE.BoxGeometry(0.06, 3.8, 0.06);
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.2,
    });
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const dist = 9.5;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 2.25, pz);
      pillar.lookAt(0, 2.25, 0);
      this.showroomGroup.add(pillar);

      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(
        Math.cos(ang) * (dist - 0.1),
        2.1,
        Math.sin(ang) * (dist - 0.1),
      );
      this.showroomGroup.add(strip);
    }
  }

  private bindEvents(): void {
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.handleContextLost,
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleResize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.requestOnDemandRender();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.onContextStatus(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.onContextStatus(false);
    this.requestOnDemandRender();
  };

  private swapModel(model: LoadedVehicleModel, spec: CarSpec): void {
    if (this.currentModel) {
      this.carWrapper.remove(this.currentModel.root);
      this.currentModel.dispose();
      this.currentModel = null;
    }
    this.currentModel = model;
    this.carWrapper.add(model.root);
    this.contactShadowMesh.scale.set(
      spec.width * 1.15,
      1,
      spec.length * 0.65,
    );
    if (this.inspectParts) {
      model.bodyShellGroup.position.y = this.inspectLift;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.requestOnDemandRender();
  }

  async loadStaticGlbCar(spec: CarSpec): Promise<void> {
    const seq = ++this.loadSequence;
    const url = `/models/${spec.id}.glb`;
    try {
      const model = await loadStaticGlbFromUrl(url, spec.id, this.isSoftwareGl);
      if (seq !== this.loadSequence) {
        model.dispose();
        return;
      }
      this.swapModel(model, spec);
      this.onModelStatus?.(null);
    } catch (error) {
      if (seq !== this.loadSequence) return;
      const msg =
        error instanceof Error ? error.message : `Failed to load ${url}`;
      this.onModelStatus?.(msg);
    }
  }

  attachCustomBuild(model: LoadedVehicleModel, spec: CarSpec): void {
    this.loadSequence++;
    this.swapModel(model, spec);
  }

  setInspectParts(enabled: boolean): void {
    this.inspectParts = enabled;
    this.requestOnDemandRender();
  }

  setTurntableSpin(enabled: boolean): void {
    this.turntableSpin = enabled;
    this.requestOnDemandRender();
  }

  resetCamera(): void {
    this.camera.position.set(4.35, 1.88, 5.15);
    this.controls.target.set(0, 0.45, 0);
    this.turntableAngle = 0.54;
    this.carWrapper.rotation.y = this.turntableAngle;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.requestOnDemandRender();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    let polls = 0;
    const poll = () => {
      polls += 1;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED && polls < 40) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private requestOnDemandRender(): void {
    if (this.contextLost) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      this.renderDirty = false;
      this.stepShowroomVisuals(0.016);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      const done = () => {
        this.renderBusy = false;
        if (
          this.renderDirty ||
          this.turntableSpin ||
          Math.abs(this.inspectLift - (this.inspectParts ? 0.56 : 0)) > 0.005
        ) {
          this.requestOnDemandRender();
        }
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private stepShowroomVisuals(dt: number): void {
    if (this.turntableSpin) {
      this.turntableAngle += dt * 0.35;
      this.carWrapper.rotation.y = this.turntableAngle;
    }
    const targetLift = this.inspectParts ? 0.56 : 0;
    this.inspectLift = THREE.MathUtils.damp(this.inspectLift, targetLift, 8, dt);
    if (this.currentModel) {
      this.currentModel.bodyShellGroup.position.y = this.inspectLift;
    }
  }

  dispose(): void {
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );
    this.resizeObserver?.disconnect();
    if (this.currentModel) {
      this.currentModel.dispose();
    }
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
