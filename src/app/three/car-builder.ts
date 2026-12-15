import * as THREE from 'three';
import {
  BodyArchetype,
  CarSpec,
  EngineId,
  InteriorId,
  SuspensionId,
  getEnginePreset,
  getInteriorPreset,
  getSuspensionPreset,
} from './car-catalog';
import {
  getCarbonTexture,
  getGaugeClusterTexture,
  getLiveryPaintTexture,
  getQuiltedLeatherBump,
  getTireTreadBump,
} from './procedural-textures';

export interface CarCustomization {
  paintHex: string; // 'default' or '#rrggbb'
  interiorId: InteriorId;
  engineId: EngineId;
  suspensionId: SuspensionId;
}

export interface CarBuildResult {
  root: THREE.Group;
  bodyShellGroup: THREE.Group;
  interiorGroup: THREE.Group;
  engineGroup: THREE.Group;
  steeringWheel: THREE.Object3D | null;
  steeringPivots: THREE.Object3D[];
  wheels: THREE.Object3D[];
  cockpitEyeLocal: THREE.Vector3;
  cockpitLookLocal: THREE.Vector3;
  dispose: () => void;
}

function getProfilePoints(spec: CarSpec): [number, number][] {
  const halfL = spec.length * 0.5;
  const h = spec.height;
  const base = spec.groundClearance;

  const mapArchetype = (arch: BodyArchetype): [number, number][] => {
    switch (arch) {
      case 'wedge':
        return [
          [-halfL, base + 0.04],
          [-halfL * 0.96, h * 0.62],
          [-halfL * 0.35, h * 0.88],
          [halfL * 0.05, h * 0.96],
          [halfL * 0.68, h * 0.54],
          [halfL, base + 0.14],
          [halfL * 0.96, base],
          [-halfL * 0.95, base],
        ];
      case 'track-lmp':
        return [
          [-halfL, base + 0.05],
          [-halfL * 0.95, h * 0.58],
          [-halfL * 0.45, h * 0.68],
          [-halfL * 0.15, h * 0.98],
          [halfL * 0.28, h * 0.95],
          [halfL * 0.62, h * 0.56],
          [halfL, base + 0.16],
          [halfL * 0.96, base],
          [-halfL * 0.96, base],
        ];
      case 'f1':
        return [
          [-halfL, base + 0.06],
          [-halfL * 0.85, h * 0.55],
          [-halfL * 0.25, h * 0.95],
          [halfL * 0.05, h * 0.62],
          [halfL * 0.95, h * 0.28],
          [halfL, base + 0.08],
          [halfL * 0.92, base],
          [-halfL * 0.92, base],
        ];
      case 'suv-6x6':
        return [
          [-halfL, base + 0.1],
          [-halfL * 0.98, h * 0.66],
          [-halfL * 0.32, h * 0.68],
          [-halfL * 0.22, h],
          [halfL * 0.48, h],
          [halfL * 0.6, h * 0.66],
          [halfL * 0.96, h * 0.62],
          [halfL, base + 0.14],
          [halfL * 0.94, base],
          [-halfL * 0.94, base],
        ];
      case 'van':
        return [
          [-halfL, base + 0.05],
          [-halfL * 0.96, h * 0.94],
          [halfL * 0.36, h * 0.98],
          [halfL * 0.78, h * 0.64],
          [halfL, base + 0.14],
          [halfL * 0.96, base],
          [-halfL * 0.95, base],
        ];
      case 'coupe':
      case 'classic-gt':
        return [
          [-halfL, base + 0.06],
          [-halfL * 0.94, h * 0.66],
          [-halfL * 0.42, h * 0.96],
          [halfL * 0.12, h * 0.97],
          [halfL * 0.45, h * 0.62],
          [halfL * 0.96, h * 0.46],
          [halfL, base + 0.12],
          [halfL * 0.95, base],
          [-halfL * 0.95, base],
        ];
      case 'sedan':
        return [
          [-halfL, base + 0.06],
          [-halfL * 0.95, h * 0.68],
          [-halfL * 0.48, h * 0.98],
          [halfL * 0.25, h * 0.98],
          [halfL * 0.56, h * 0.64],
          [halfL * 0.96, h * 0.48],
          [halfL, base + 0.12],
          [halfL * 0.95, base],
          [-halfL * 0.95, base],
        ];
      case 'roadster':
        return [
          [-halfL, base + 0.05],
          [-halfL * 0.95, h * 0.66],
          [-halfL * 0.28, h * 0.78],
          [-halfL * 0.1, h * 0.7],
          [halfL * 0.35, h * 0.78],
          [halfL * 0.74, h * 0.54],
          [halfL, base + 0.14],
          [halfL * 0.96, base],
          [-halfL * 0.95, base],
        ];
      case 'streamliner':
        return [
          [-halfL, base + 0.04],
          [-halfL * 0.9, h * 0.45],
          [-halfL * 0.3, h * 0.94],
          [halfL * 0.25, h * 0.96],
          [halfL * 0.76, h * 0.52],
          [halfL, base + 0.12],
          [halfL * 0.96, base],
          [-halfL * 0.95, base],
        ];
      case 'hypercar':
      default:
        return [
          [-halfL, base + 0.05],
          [-halfL * 0.95, h * 0.62],
          [-halfL * 0.4, h * 0.76],
          [-halfL * 0.12, h * 0.98],
          [halfL * 0.32, h * 0.95],
          [halfL * 0.68, h * 0.54],
          [halfL, base + 0.14],
          [halfL * 0.96, base],
          [-halfL * 0.95, base],
        ];
    }
  };

  return mapArchetype(spec.archetype);
}

function buildWheel(
  radius: number,
  width: number,
  rimHex: string,
  caliperHex: string,
  springHex: string,
  hasAeroCover: boolean,
  sideSign: number, // +1 left (+X), -1 right (-X)
  tireTex: THREE.Texture,
  isSoftwareGl: boolean,
  geometriesToDispose: THREE.BufferGeometry[],
  materialsToDispose: THREE.Material[],
): {wheelGroup: THREE.Group; assemblyGroup: THREE.Group} {
  const assemblyGroup = new THREE.Group();
  const wheelGroup = new THREE.Group();

  // Tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24, 1);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16171b,
    roughness: 0.85,
    metalness: 0.05,
    bumpMap: tireTex,
    bumpScale: 0.015,
  });
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = !isSoftwareGl;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);
  geometriesToDispose.push(tireGeo);
  materialsToDispose.push(tireMat);

  // Sidewall Rim Barrel
  const rimRadius = radius * 0.66;
  const rimGeo = new THREE.CylinderGeometry(rimRadius, rimRadius, width * 0.84, 20, 1);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(rimHex),
    roughness: 0.24,
    metalness: 0.88,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  wheelGroup.add(rimMesh);
  geometriesToDispose.push(rimGeo);
  materialsToDispose.push(rimMat);

  const rimLipGeo = new THREE.TorusGeometry(rimRadius * 0.96, 0.016, 8, 24);
  rimLipGeo.rotateY(Math.PI / 2);
  const rimLip = new THREE.Mesh(rimLipGeo, rimMat);
  rimLip.position.x = sideSign * (width * 0.45);
  wheelGroup.add(rimLip);
  geometriesToDispose.push(rimLipGeo);

  if (hasAeroCover) {
    const coverGeo = new THREE.CylinderGeometry(
      rimRadius * 0.96,
      rimRadius * 0.96,
      0.024,
      24,
    );
    coverGeo.rotateZ(Math.PI / 2);
    const coverMat = new THREE.MeshStandardMaterial({
      color: 0x181a20,
      roughness: 0.22,
      metalness: 0.65,
    });
    const cover = new THREE.Mesh(coverGeo, coverMat);
    cover.position.x = sideSign * (width * 0.43);
    wheelGroup.add(cover);

    const finGeo = new THREE.BoxGeometry(0.032, rimRadius * 1.68, 0.026);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo, rimMat);
      fin.position.x = sideSign * (width * 0.44);
      fin.rotation.x = (i * Math.PI) / 4;
      wheelGroup.add(fin);
    }
    geometriesToDispose.push(coverGeo, finGeo);
    materialsToDispose.push(coverMat);
  } else {
    // 5 twin-spokes
    const spokeGeo = new THREE.BoxGeometry(0.025, rimRadius * 1.82, 0.036);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.x = sideSign * (width * 0.42);
      spoke.rotation.x = (i * Math.PI) / 5;
      wheelGroup.add(spoke);
    }
    geometriesToDispose.push(spokeGeo);

    // Center lock nut
    const capGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.04, 12);
    capGeo.rotateZ(Math.PI / 2);
    const capMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(caliperHex),
      metalness: 0.9,
      roughness: 0.2,
    });
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.x = sideSign * (width * 0.43);
    wheelGroup.add(cap);
    geometriesToDispose.push(capGeo);
    materialsToDispose.push(capMat);
  }

  // Cross-drilled brake rotor & caliper (mounted on non-spinning hub assembly)
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.78, rimRadius * 0.78, 0.03, 20);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    metalness: 0.85,
    roughness: 0.35,
  });
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = -sideSign * (width * 0.18);
  assemblyGroup.add(rotor);
  geometriesToDispose.push(rotorGeo);
  materialsToDispose.push(rotorMat);

  const caliperGeo = new THREE.BoxGeometry(0.07, rimRadius * 0.56, rimRadius * 0.38);
  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(caliperHex),
    metalness: 0.5,
    roughness: 0.28,
  });
  const caliper = new THREE.Mesh(caliperGeo, caliperMat);
  caliper.position.set(-sideSign * (width * 0.16), rimRadius * 0.15, -rimRadius * 0.45);
  assemblyGroup.add(caliper);
  geometriesToDispose.push(caliperGeo);
  materialsToDispose.push(caliperMat);

  // Suspension strut coilover
  const strutGeo = new THREE.CylinderGeometry(0.036, 0.036, radius * 0.95, 10);
  const strutMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(springHex),
    metalness: 0.65,
    roughness: 0.3,
  });
  const strut = new THREE.Mesh(strutGeo, strutMat);
  strut.position.set(-sideSign * (width * 0.45), radius * 0.42, 0);
  strut.rotation.z = sideSign * 0.18;
  assemblyGroup.add(strut);
  geometriesToDispose.push(strutGeo);
  materialsToDispose.push(strutMat);

  assemblyGroup.add(wheelGroup);
  return {wheelGroup, assemblyGroup};
}

function buildInterior(
  spec: CarSpec,
  interiorId: InteriorId,
  maxAnisotropy: number,
  geometriesToDispose: THREE.BufferGeometry[],
  materialsToDispose: THREE.Material[],
): {
  interiorGroup: THREE.Group;
  steeringWheel: THREE.Group;
  eyeLocal: THREE.Vector3;
  lookLocal: THREE.Vector3;
} {
  const preset = getInteriorPreset(interiorId);
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'interior_cockpit';

  const quiltBump = getQuiltedLeatherBump(maxAnisotropy);
  const carbon = getCarbonTexture(maxAnisotropy);
  const gaugeTex = getGaugeClusterTexture(preset.ambientHex, maxAnisotropy);

  const leatherPrimaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.seatPrimary),
    roughness: 0.62,
    metalness: 0.08,
    bumpMap: quiltBump,
    bumpScale: 0.012,
  });
  const leatherSecondaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.seatSecondary),
    roughness: 0.55,
    metalness: 0.12,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.dashHex),
    roughness: 0.58,
    metalness: 0.1,
  });
  const trimCarbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carbon.map,
    bumpMap: carbon.bumpMap,
    bumpScale: 0.01,
    roughness: 0.35,
    metalness: 0.25,
  });
  const ambientGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.ambientHex),
    emissive: new THREE.Color(preset.ambientHex),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  materialsToDispose.push(
    leatherPrimaryMat,
    leatherSecondaryMat,
    dashMat,
    trimCarbonMat,
    ambientGlowMat,
  );

  const cabinY = spec.groundClearance + 0.11;
  const cabinWidth = spec.width * 0.7;
  const driverX = spec.centralSeat ? 0 : cabinWidth * 0.24;

  // Floor tub
  const floorGeo = new THREE.BoxGeometry(cabinWidth, 0.05, spec.length * 0.42);
  const floor = new THREE.Mesh(floorGeo, leatherSecondaryMat);
  floor.position.set(0, cabinY, 0.05);
  interiorGroup.add(floor);
  geometriesToDispose.push(floorGeo);

  // Center console tunnel
  const consoleGeo = new THREE.BoxGeometry(cabinWidth * 0.2, 0.24, spec.length * 0.38);
  const consoleMesh = new THREE.Mesh(consoleGeo, trimCarbonMat);
  consoleMesh.position.set(0, cabinY + 0.14, 0.08);
  interiorGroup.add(consoleMesh);
  geometriesToDispose.push(consoleGeo);

  // Center ambient strip
  const stripGeo = new THREE.BoxGeometry(cabinWidth * 0.88, 0.02, 0.03);
  const strip = new THREE.Mesh(stripGeo, ambientGlowMat);
  strip.position.set(0, cabinY + 0.42, 0.62);
  interiorGroup.add(strip);
  geometriesToDispose.push(stripGeo);

  // Dashboard cowl
  const dashGeo = new THREE.BoxGeometry(cabinWidth * 0.92, 0.24, 0.38);
  const dash = new THREE.Mesh(dashGeo, dashMat);
  dash.position.set(0, cabinY + 0.36, 0.56);
  interiorGroup.add(dash);
  geometriesToDispose.push(dashGeo);

  // Digital Gauge Cluster Screen
  const screenGeo = new THREE.PlaneGeometry(0.4, 0.14);
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gaugeTex,
    emissiveMap: gaugeTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.9,
    roughness: 0.18,
  });
  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.position.set(driverX, cabinY + 0.46, 0.36);
  screen.rotation.y = Math.PI;
  interiorGroup.add(screen);
  geometriesToDispose.push(screenGeo);
  materialsToDispose.push(screenMat);

  // Turbine Air Vents (positioned clear of digital instrument screen)
  const ventGeo = new THREE.TorusGeometry(0.038, 0.009, 10, 20);
  for (const vx of [-cabinWidth * 0.4, -0.07, 0.07]) {
    const vent = new THREE.Mesh(ventGeo, ambientGlowMat);
    vent.position.set(vx, cabinY + 0.34, 0.365);
    interiorGroup.add(vent);
  }
  geometriesToDispose.push(ventGeo);

  // Seats (1 central or 2 side-by-side)
  const seatOffsets = spec.centralSeat ? [0] : [driverX, -driverX];
  const baseGeo = new THREE.BoxGeometry(0.42, 0.1, 0.46);
  const backGeo = new THREE.BoxGeometry(0.4, 0.58, 0.1);
  const bolsterGeo = new THREE.BoxGeometry(0.08, 0.48, 0.16);
  const headGeo = new THREE.BoxGeometry(0.24, 0.18, 0.09);

  for (const sx of seatOffsets) {
    const seatGroup = new THREE.Group();
    const sBase = new THREE.Mesh(baseGeo, leatherPrimaryMat);
    sBase.position.set(0, 0.06, 0);
    seatGroup.add(sBase);

    const sBack = new THREE.Mesh(backGeo, leatherPrimaryMat);
    sBack.position.set(0, 0.34, -0.2);
    sBack.rotation.x = -0.18;
    seatGroup.add(sBack);

    const bLeft = new THREE.Mesh(bolsterGeo, leatherSecondaryMat);
    bLeft.position.set(0.2, 0.28, -0.16);
    bLeft.rotation.x = -0.18;
    seatGroup.add(bLeft);

    const bRight = new THREE.Mesh(bolsterGeo, leatherSecondaryMat);
    bRight.position.set(-0.2, 0.28, -0.16);
    bRight.rotation.x = -0.18;
    seatGroup.add(bRight);

    const head = new THREE.Mesh(headGeo, leatherSecondaryMat);
    head.position.set(0, 0.66, -0.26);
    seatGroup.add(head);

    seatGroup.position.set(sx, cabinY + 0.04, -0.18);
    interiorGroup.add(seatGroup);
  }
  geometriesToDispose.push(baseGeo, backGeo, bolsterGeo, headGeo);

  // Steering Wheel Pivot Node (named steering_wheel for .glb compatibility)
  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'steering_wheel';
  steeringWheel.position.set(driverX, cabinY + 0.43, 0.22);
  steeringWheel.rotation.x = -0.24;

  const wheelRimGeo = new THREE.TorusGeometry(0.145, 0.02, 12, 28);
  const wheelRimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.wheelRimHex),
    roughness: 0.42,
    metalness: 0.2,
  });
  const wheelRim = new THREE.Mesh(wheelRimGeo, wheelRimMat);
  steeringWheel.add(wheelRim);

  const hubGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.036, 16);
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, leatherPrimaryMat);
  steeringWheel.add(hub);

  const spokeHGeo = new THREE.BoxGeometry(0.26, 0.024, 0.02);
  const spokeH = new THREE.Mesh(spokeHGeo, trimCarbonMat);
  steeringWheel.add(spokeH);

  const spokeVGeo = new THREE.BoxGeometry(0.032, 0.13, 0.02);
  const spokeV = new THREE.Mesh(spokeVGeo, trimCarbonMat);
  spokeV.position.set(0, -0.065, 0);
  steeringWheel.add(spokeV);

  // Top 12-o'clock center marker
  const markerGeo = new THREE.BoxGeometry(0.016, 0.04, 0.046);
  const marker = new THREE.Mesh(markerGeo, ambientGlowMat);
  marker.position.set(0, 0.145, 0);
  steeringWheel.add(marker);

  interiorGroup.add(steeringWheel);
  geometriesToDispose.push(wheelRimGeo, hubGeo, spokeHGeo, spokeVGeo, markerGeo);
  materialsToDispose.push(wheelRimMat);

  // Driver Eye Position inside cockpit
  const eyeLocal = new THREE.Vector3(driverX, cabinY + 0.72, -0.2);
  const lookLocal = new THREE.Vector3(driverX, cabinY + 0.54, 3.2);

  return {interiorGroup, steeringWheel, eyeLocal, lookLocal};
}

function buildEngineBay(
  spec: CarSpec,
  engineId: EngineId,
  geometriesToDispose: THREE.BufferGeometry[],
  materialsToDispose: THREE.Material[],
): THREE.Group {
  const preset = getEnginePreset(engineId);
  const engineGroup = new THREE.Group();
  engineGroup.name = 'engine_bay';

  const blockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.blockHex),
    metalness: 0.85,
    roughness: 0.28,
  });
  const intakeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.intakeHex),
    metalness: 0.55,
    roughness: 0.36,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(preset.accentHex),
    metalness: 0.72,
    roughness: 0.24,
  });
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    metalness: 0.92,
    roughness: 0.2,
  });

  materialsToDispose.push(blockMat, intakeMat, accentMat, exhaustMat);

  const zPos =
    spec.engineLayout === 'front'
      ? spec.length * 0.27
      : spec.engineLayout === 'rear'
        ? -spec.length * 0.32
        : -spec.length * 0.22;
  const yPos = spec.groundClearance + 0.22;

  // Main engine block
  const blockGeo = new THREE.BoxGeometry(0.46, 0.26, 0.62);
  const block = new THREE.Mesh(blockGeo, blockMat);
  block.position.set(0, yPos + 0.14, zPos);
  engineGroup.add(block);
  geometriesToDispose.push(blockGeo);

  // Dual V-banks / valve covers
  const bankGeo = new THREE.BoxGeometry(0.18, 0.12, 0.56);
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(bankGeo, intakeMat);
    bank.position.set(side * 0.2, yPos + 0.29, zPos);
    bank.rotation.z = side * -0.35;
    engineGroup.add(bank);
  }
  geometriesToDispose.push(bankGeo);

  if (engineId === 'v8-supercharged') {
    // Tall Arias chrome supercharger & triple red butterfly scoop
    const blowerGeo = new THREE.BoxGeometry(0.24, 0.18, 0.42);
    const blower = new THREE.Mesh(blowerGeo, exhaustMat);
    blower.position.set(0, yPos + 0.39, zPos);
    engineGroup.add(blower);

    const scoopGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12);
    scoopGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.08, 0, 0.08]) {
      const barrel = new THREE.Mesh(scoopGeo, accentMat);
      barrel.position.set(sx, yPos + 0.53, zPos + 0.08);
      engineGroup.add(barrel);
    }
    geometriesToDispose.push(blowerGeo, scoopGeo);
  } else if (engineId === 'v8-twinturbo') {
    // Dual billet turbo snails
    const turboGeo = new THREE.TorusGeometry(0.085, 0.036, 10, 18);
    for (const side of [-1, 1]) {
      const turbo = new THREE.Mesh(turboGeo, exhaustMat);
      turbo.position.set(side * 0.31, yPos + 0.26, zPos - 0.12);
      turbo.rotation.y = Math.PI / 2;
      engineGroup.add(turbo);
    }
    geometriesToDispose.push(turboGeo);
  } else if (engineId === 'quad-ev') {
    // Electric motor canisters + copper busbars
    const motorGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.32, 16);
    motorGeo.rotateZ(Math.PI / 2);
    for (const mz of [zPos - 0.15, zPos + 0.15]) {
      const motor = new THREE.Mesh(motorGeo, accentMat);
      motor.position.set(0, yPos + 0.32, mz);
      engineGroup.add(motor);
    }
    geometriesToDispose.push(motorGeo);
  } else {
    // V12 gold/carbon intake plenums
    const plenumGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.54, 12);
    plenumGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const plenum = new THREE.Mesh(plenumGeo, accentMat);
      plenum.position.set(side * 0.11, yPos + 0.38, zPos);
      engineGroup.add(plenum);
    }
    geometriesToDispose.push(plenumGeo);
  }

  // Front Cooling Radiator & Fan Shroud
  const radGeo = new THREE.BoxGeometry(0.68, 0.26, 0.06);
  const rad = new THREE.Mesh(radGeo, exhaustMat);
  rad.position.set(0, spec.groundClearance + 0.22, spec.length * 0.41);
  engineGroup.add(rad);

  const fanRingGeo = new THREE.TorusGeometry(0.1, 0.018, 8, 18);
  const fan = new THREE.Mesh(fanRingGeo, intakeMat);
  fan.position.set(0, spec.groundClearance + 0.22, spec.length * 0.37);
  engineGroup.add(fan);
  geometriesToDispose.push(radGeo, fanRingGeo);

  return engineGroup;
}

export function buildCarModel(
  spec: CarSpec,
  customization: CarCustomization,
  isSoftwareGl = false,
  maxAnisotropy = 4,
): CarBuildResult {
  const root = new THREE.Group();
  root.name = `car_${spec.id}`;

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const bodyShellGroup = new THREE.Group();
  bodyShellGroup.name = 'body_shell';

  const paintHex =
    customization.paintHex === 'default' ? spec.defaultPaint : customization.paintHex;
  const suspPreset = getSuspensionPreset(customization.suspensionId);
  const rideOffset = suspPreset.rideOffset;

  const carbon = getCarbonTexture(maxAnisotropy);
  const tireTex = getTireTreadBump(maxAnisotropy);
  const liveryTex = getLiveryPaintTexture(
    paintHex,
    spec.secondaryHex,
    spec.accentHex,
    spec.livery,
    spec.racingNumber,
    maxAnisotropy,
  );

  // Main Paint Material (MeshPhysicalMaterial with clearcoat)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: liveryTex ? 0xffffff : new THREE.Color(paintHex),
    map: liveryTex ?? null,
    metalness: spec.livery === 'exposed-carbon' ? 0.35 : 0.65,
    roughness: spec.livery === 'exposed-carbon' ? 0.32 : 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carbon.map,
    bumpMap: carbon.bumpMap,
    bumpScale: 0.008,
    metalness: 0.25,
    roughness: 0.4,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.05,
    roughness: 0.06,
    transparent: true,
    opacity: isSoftwareGl ? 0.34 : 0.38,
    depthWrite: false,
    clearcoat: 1.0,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: new THREE.Color(0xe0f2fe),
    emissiveIntensity: 1.6,
    roughness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xdc2626),
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    metalness: 0.55,
    roughness: 0.25,
  });

  materialsToDispose.push(
    paintMat,
    carbonMat,
    glassMat,
    headlightMat,
    taillightMat,
    accentMat,
  );

  // 1. Sculpted Side Profile ExtrudeGeometry
  const pts = getProfilePoints(spec);
  const shape = new THREE.Shape();
  // Note: Shape X corresponds to car Z (forward +Z), Shape Y corresponds to car Y (up +Y)
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const bodyCoreWidth = spec.archetype === 'f1' ? spec.width * 0.38 : spec.width * 0.84;
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: bodyCoreWidth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    steps: 1,
  });
  // Rotate so shape X -> +Z (forward), depth -> X (width), shape Y -> +Y
  extrudeGeo.rotateY(-Math.PI / 2);
  extrudeGeo.translate(bodyCoreWidth * 0.5, rideOffset, 0);
  extrudeGeo.computeVertexNormals();

  const mainBody = new THREE.Mesh(extrudeGeo, paintMat);
  mainBody.castShadow = !isSoftwareGl;
  mainBody.receiveShadow = true;
  bodyShellGroup.add(mainBody);
  geometriesToDispose.push(extrudeGeo);

  // 2. Sculpted Wheel Fender Haunches & Side Skirts
  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;
  const skirtGeo = new THREE.BoxGeometry(spec.width * 0.96, 0.07, spec.length * 0.88);
  const skirt = new THREE.Mesh(skirtGeo, carbonMat);
  skirt.position.set(0, spec.groundClearance + rideOffset + 0.03, 0);
  bodyShellGroup.add(skirt);
  geometriesToDispose.push(skirtGeo);

  // Front Splitter
  const splitterGeo = new THREE.BoxGeometry(spec.width * 0.98, 0.04, 0.36);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, spec.groundClearance + rideOffset + 0.02, halfL - 0.05);
  bodyShellGroup.add(splitter);
  geometriesToDispose.push(splitterGeo);

  // Rear Diffuser + Exhausts
  const diffuserGeo = new THREE.BoxGeometry(spec.width * 0.86, 0.14, 0.28);
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, spec.groundClearance + rideOffset + 0.08, -halfL + 0.05);
  bodyShellGroup.add(diffuser);
  geometriesToDispose.push(diffuserGeo);

  const exhaustGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.14, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustOffsets =
    spec.engineLayout === 'mid' ? [-0.22, -0.08, 0.08, 0.22] : [-halfW * 0.52, halfW * 0.52];
  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(exhaustGeo, accentMat);
    pipe.position.set(ex, spec.groundClearance + rideOffset + 0.18, -halfL - 0.02);
    bodyShellGroup.add(pipe);
  }
  geometriesToDispose.push(exhaustGeo);

  // 3. Glass Windshield & Canopy (unless open-cockpit F1/Roadster)
  if (!spec.isOpenCockpit) {
    const canopyGeo = new THREE.BoxGeometry(
      spec.width * 0.68,
      spec.height * 0.28,
      spec.length * 0.36,
    );
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(
      0,
      spec.height * 0.78 + rideOffset,
      spec.archetype === 'suv-6x6' ? 0.2 : 0.08,
    );
    canopy.renderOrder = 2;
    bodyShellGroup.add(canopy);
    geometriesToDispose.push(canopyGeo);
  } else {
    // Low windscreen lip + twin speedster roll hoops
    const visorGeo = new THREE.BoxGeometry(spec.width * 0.64, 0.14, 0.05);
    const visor = new THREE.Mesh(visorGeo, glassMat);
    visor.position.set(0, spec.height * 0.68 + rideOffset, 0.42);
    visor.rotation.x = -0.45;
    bodyShellGroup.add(visor);
    geometriesToDispose.push(visorGeo);
  }

  // 4. Roof Scoop / Snorkel
  if (spec.hasRoofScoop) {
    const scoopGeo = new THREE.BoxGeometry(0.24, 0.12, 0.52);
    const scoop = new THREE.Mesh(scoopGeo, carbonMat);
    scoop.position.set(0, spec.height + rideOffset + 0.05, -0.18);
    bodyShellGroup.add(scoop);
    geometriesToDispose.push(scoopGeo);
  }

  // 5. LED Headlights & Taillights
  const headGeo = new THREE.BoxGeometry(0.28, 0.07, 0.08);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(headGeo, headlightMat);
    hl.position.set(
      side * halfW * 0.64,
      spec.groundClearance + rideOffset + 0.24,
      halfL - 0.06,
    );
    bodyShellGroup.add(hl);
  }
  geometriesToDispose.push(headGeo);

  const tailGeo = new THREE.BoxGeometry(spec.width * 0.78, 0.05, 0.06);
  const tl = new THREE.Mesh(tailGeo, taillightMat);
  tl.position.set(0, spec.groundClearance + rideOffset + 0.36, -halfL + 0.02);
  bodyShellGroup.add(tl);
  geometriesToDispose.push(tailGeo);

  // 6. Wing / Aero Assembly
  if (spec.wingStyle !== 'none') {
    const wingY =
      spec.wingStyle === 'roof-wing'
        ? spec.height + rideOffset + 0.16
        : spec.height * 0.86 + rideOffset + 0.14;
    const wingZ = -halfL + 0.18;
    const wingSpan = spec.width * 0.96;

    if (spec.wingStyle === 'twin-fin') {
      const finGeo = new THREE.BoxGeometry(0.05, 0.36, 0.62);
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(finGeo, carbonMat);
        fin.position.set(side * halfW * 0.55, wingY - 0.05, wingZ + 0.12);
        bodyShellGroup.add(fin);
      }
      geometriesToDispose.push(finGeo);
    } else if (spec.wingStyle === 'ducktail') {
      const duckGeo = new THREE.BoxGeometry(spec.width * 0.82, 0.08, 0.24);
      const duck = new THREE.Mesh(duckGeo, paintMat);
      duck.position.set(0, spec.height * 0.66 + rideOffset, -halfL + 0.12);
      duck.rotation.x = 0.28;
      bodyShellGroup.add(duck);
      geometriesToDispose.push(duckGeo);
    } else {
      const bladeGeo = new THREE.BoxGeometry(wingSpan, 0.045, 0.34);
      const blade = new THREE.Mesh(bladeGeo, carbonMat);
      blade.position.set(0, wingY, wingZ);
      blade.castShadow = !isSoftwareGl;
      bodyShellGroup.add(blade);

      const pylonGeo = new THREE.BoxGeometry(0.04, 0.28, 0.16);
      for (const side of [-1, 1]) {
        const pylon = new THREE.Mesh(pylonGeo, accentMat);
        pylon.position.set(side * halfW * 0.42, wingY - 0.14, wingZ);
        bodyShellGroup.add(pylon);

        const endplateGeo = new THREE.BoxGeometry(0.03, 0.22, 0.42);
        const endplate = new THREE.Mesh(endplateGeo, paintMat);
        endplate.position.set(side * (wingSpan * 0.5), wingY, wingZ);
        bodyShellGroup.add(endplate);
        geometriesToDispose.push(endplateGeo);
      }
      geometriesToDispose.push(bladeGeo, pylonGeo);
    }
  }

  // 7. Side Mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.16, 0.07, 0.1);
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, carbonMat);
    mirror.position.set(side * (halfW + 0.04), spec.height * 0.62 + rideOffset, 0.32);
    bodyShellGroup.add(mirror);
  }
  geometriesToDispose.push(mirrorGeo);

  root.add(bodyShellGroup);

  // 8. Full Cockpit Interior
  const {interiorGroup, steeringWheel, eyeLocal, lookLocal} = buildInterior(
    spec,
    customization.interiorId,
    maxAnisotropy,
    geometriesToDispose,
    materialsToDispose,
  );
  interiorGroup.position.y = rideOffset;
  root.add(interiorGroup);

  // 9. Engine Bay & Mechanical Cooling/Suspension
  const engineGroup = buildEngineBay(
    spec,
    customization.engineId,
    geometriesToDispose,
    materialsToDispose,
  );
  engineGroup.position.y = rideOffset;
  root.add(engineGroup);

  // 10. Grounded Wheels (4-wheel or 6-wheel layouts!)
  const wheels: THREE.Object3D[] = [];
  const steeringPivots: THREE.Object3D[] = [];

  const frontZ = halfL * 0.62;
  const rearZ = -halfL * 0.62;
  const midZ = spec.wheelLayout === '6w-truck' ? -halfL * 0.14 : halfL * 0.26;
  const trackX = halfW - (spec.archetype === 'f1' ? 0.12 : 0.14);

  interface WheelMount {
    name: string;
    x: number;
    z: number;
    radius: number;
    width: number;
    steerable: boolean;
    sideSign: number;
    aeroCover: boolean;
  }

  const mounts: WheelMount[] = [
    {
      name: 'wheel_fl',
      x: trackX,
      z: frontZ,
      radius: spec.wheelLayout === '6w-f1' ? spec.wheelRadius * 0.72 : spec.wheelRadius,
      width: 0.28,
      steerable: true,
      sideSign: 1,
      aeroCover: Boolean(spec.hasAeroWheelCovers && spec.archetype === 'streamliner'),
    },
    {
      name: 'wheel_fr',
      x: -trackX,
      z: frontZ,
      radius: spec.wheelLayout === '6w-f1' ? spec.wheelRadius * 0.72 : spec.wheelRadius,
      width: 0.28,
      steerable: true,
      sideSign: -1,
      aeroCover: Boolean(spec.hasAeroWheelCovers && spec.archetype === 'streamliner'),
    },
    {
      name: 'wheel_rl',
      x: trackX,
      z: rearZ,
      radius: spec.wheelLayout === '6w-f1' ? spec.wheelRadius * 1.12 : spec.wheelRadius,
      width: spec.wheelLayout === '6w-f1' ? 0.42 : 0.32,
      steerable: false,
      sideSign: 1,
      aeroCover: Boolean(spec.hasAeroWheelCovers),
    },
    {
      name: 'wheel_rr',
      x: -trackX,
      z: rearZ,
      radius: spec.wheelLayout === '6w-f1' ? spec.wheelRadius * 1.12 : spec.wheelRadius,
      width: spec.wheelLayout === '6w-f1' ? 0.42 : 0.32,
      steerable: false,
      sideSign: -1,
      aeroCover: Boolean(spec.hasAeroWheelCovers),
    },
  ];

  if (spec.wheelLayout !== '4w') {
    const midRadius =
      spec.wheelLayout === '6w-f1' ? spec.wheelRadius * 0.72 : spec.wheelRadius;
    const midSteer = spec.wheelLayout === '6w-f1' || spec.wheelLayout === '6w-super';
    mounts.push(
      {
        name: 'wheel_ml',
        x: trackX,
        z: midZ,
        radius: midRadius,
        width: 0.28,
        steerable: midSteer,
        sideSign: 1,
        aeroCover: false,
      },
      {
        name: 'wheel_mr',
        x: -trackX,
        z: midZ,
        radius: midRadius,
        width: 0.28,
        steerable: midSteer,
        sideSign: -1,
        aeroCover: false,
      },
    );
  }

  for (const m of mounts) {
    const {wheelGroup, assemblyGroup} = buildWheel(
      m.radius,
      m.width,
      spec.rimHex,
      suspPreset.caliperHex,
      suspPreset.springHex,
      m.aeroCover,
      m.sideSign,
      tireTex,
      isSoftwareGl,
      geometriesToDispose,
      materialsToDispose,
    );
    assemblyGroup.name = `${m.name}_pivot`;
    wheelGroup.name = m.name;
    assemblyGroup.position.set(m.x, m.radius, m.z);
    root.add(assemblyGroup);
    wheels.push(wheelGroup);
    if (m.steerable) {
      steeringPivots.push(assemblyGroup);
    }
  }

  const dispose = () => {
    for (const g of geometriesToDispose) {
      g.dispose();
    }
    for (const m of materialsToDispose) {
      m.dispose();
    }
  };

  return {
    root,
    bodyShellGroup,
    interiorGroup,
    engineGroup,
    steeringWheel,
    steeringPivots,
    wheels,
    cockpitEyeLocal: eyeLocal.clone().add(new THREE.Vector3(0, rideOffset, 0)),
    cockpitLookLocal: lookLocal.clone().add(new THREE.Vector3(0, rideOffset, 0)),
    dispose,
  };
}
