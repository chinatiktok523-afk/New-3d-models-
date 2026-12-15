import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import * as validator from 'gltf-validator';
import {CAR_CATALOG} from './car-catalog';
import type {StaticModelManifest} from './glb-pipeline';

const modelsDir = join(process.cwd(), 'public', 'models');

test('public/models/manifest.json lists all 48 universal .glb vehicle files', () => {
  const manifestPath = join(modelsDir, 'manifest.json');
  assert.equal(existsSync(manifestPath), true);

  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as StaticModelManifest;
  assert.equal(manifest.totalModels, 48);
  assert.equal(manifest.models.length, CAR_CATALOG.length);

  const catalogIds = new Set(CAR_CATALOG.map((c) => c.id));
  for (const entry of manifest.models) {
    assert.ok(catalogIds.has(entry.id), `Unexpected model id ${entry.id}`);
    assert.equal(entry.filename, `${entry.id}.glb`);
    assert.equal(entry.url, `/models/${entry.id}.glb`);
  }
});

test('all 48 .glb vehicle files pass Khronos gltf-validator with 0 errors and 0 warnings', async () => {
  for (const car of CAR_CATALOG) {
    const filePath = join(modelsDir, `${car.id}.glb`);
    assert.equal(existsSync(filePath), true, `Missing ${filePath}`);
    const buf = readFileSync(filePath);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF');

    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      extensionsRequired?: string[];
    };
    assert.equal(
      json.extensionsRequired,
      undefined,
      `${car.id}.glb should not require proprietary extensions`,
    );

    const report = await validator.validateBytes(new Uint8Array(buf));
    assert.equal(
      report.issues.numErrors,
      0,
      `${car.id}.glb has glTF validation errors`,
    );
    assert.equal(
      report.issues.numWarnings,
      0,
      `${car.id}.glb has glTF validation warnings`,
    );
  }
});
