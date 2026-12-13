import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contractRoutes } from '../mocks/handlers.ts';

const packageDir = resolve(import.meta.dirname, '../..');
const contractsDir = resolve(packageDir, '../../contracts');
const contractPath = resolve(contractsDir, 'openapi-api.json');

type OpenApi = { paths: Record<string, Record<string, unknown>> };

// Contrato de cada servicio → tipos generados que se guardan en el repositorio.
const generated = [
  { contract: 'openapi-api.json', schema: 'schema.ts' },
  { contract: 'openapi-vision.json', schema: 'vision-schema.ts' },
];

describe('contract', () => {
  it.each(generated)('D3: generated $schema matches contracts/$contract', ({ contract, schema }) => {
    const dir = mkdtempSync(join(tmpdir(), 'recetario-schema-'));
    try {
      const output = join(dir, schema);
      execFileSync(
        join(packageDir, 'node_modules/.bin/openapi-typescript'),
        [resolve(contractsDir, contract), '-o', output],
        { stdio: 'pipe' },
      );
      const committed = readFileSync(join(packageDir, 'src/api', schema), 'utf-8');
      expect(
        committed === readFileSync(output, 'utf-8'),
        `${schema} is stale: run \`pnpm --filter @recetario/client generate\``,
      ).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('D3: every contract operation has an MSW mock', () => {
    const contract = JSON.parse(readFileSync(contractPath, 'utf-8')) as OpenApi;
    const operations = Object.entries(contract.paths)
      .flatMap(([path, ops]) => Object.keys(ops).map((method) => `${method} ${path}`))
      .sort();
    const mocked = contractRoutes.map((r) => `${r.method} ${r.path}`).sort();
    expect(mocked).toEqual(operations);
  });
});
