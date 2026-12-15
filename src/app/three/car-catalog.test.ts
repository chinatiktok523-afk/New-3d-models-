import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAR_CATALOG,
  ENGINE_PRESETS,
  INTERIOR_PRESETS,
  SUSPENSION_PRESETS,
  filterCars,
  getEnginePreset,
  getInteriorPreset,
  getSuspensionPreset,
} from './car-catalog';

test('catalog contains 48 unique cars with valid preset references', () => {
  assert.equal(CAR_CATALOG.length, 48);

  const ids = new Set(CAR_CATALOG.map((c) => c.id));
  assert.equal(ids.size, CAR_CATALOG.length);

  const interiorIds = new Set(INTERIOR_PRESETS.map((p) => p.id));
  const engineIds = new Set(ENGINE_PRESETS.map((p) => p.id));
  const suspIds = new Set(SUSPENSION_PRESETS.map((p) => p.id));

  for (const car of CAR_CATALOG) {
    assert.ok(interiorIds.has(car.defaultInterior), `${car.id} interior`);
    assert.ok(engineIds.has(car.defaultEngine), `${car.id} engine`);
    assert.ok(suspIds.has(car.defaultSuspension), `${car.id} suspension`);
    assert.ok(car.topSpeedKmh > 100);
    assert.ok(car.length > 2 && car.width > 1);
  }
});

test('6-wheeler vehicles are properly configured', () => {
  const sixWheelers = CAR_CATALOG.filter((c) => c.wheelLayout !== '4w');
  assert.ok(sixWheelers.length >= 3);
  assert.ok(sixWheelers.some((c) => c.id === 'tyrrell-p34'));
  assert.ok(sixWheelers.some((c) => c.id === 'covini-c6w'));
  assert.ok(sixWheelers.some((c) => c.id === 'mercedes-g63-6x6'));
});

test('filterCars filters by category and search text cleanly', () => {
  assert.equal(filterCars('all', '').length, 48);
  assert.equal(filterCars('italian', '').length, 12);
  assert.equal(filterCars('hypercars', '').length, 12);

  const ferraris = filterCars('all', 'Ferrari');
  assert.ok(ferraris.length >= 4);
  assert.ok(ferraris.every((c) => c.brand === 'Ferrari' || c.name.includes('Ferrari')));

  assert.equal(getInteriorPreset('mansory-white-red').id, 'mansory-white-red');
  assert.equal(getEnginePreset('quad-ev').id, 'quad-ev');
  assert.equal(getSuspensionPreset('offroad-portal').id, 'offroad-portal');
});
