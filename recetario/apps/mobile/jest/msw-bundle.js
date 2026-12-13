/**
 * MSW 3 y varias de sus dependencias se publican solo como ESM (`.mjs`), y Jest, en CommonJS,
 * no los puede cargar. Para los tests se empaquetan `msw` y `msw/node` en un único fichero
 * CommonJS, que se genera una vez por versión de MSW en `node_modules/.cache`. Solo se usa en
 * Jest: la app no lleva MSW.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const esbuild = require('esbuild');

const mswDir = path.dirname(require.resolve('msw/package.json'));
const { version } = require('msw/package.json');
const outfile = path.join(__dirname, '..', 'node_modules', '.cache', 'msw-jest', `msw-${version}.cjs`);

// `@mswjs/interceptors` carga su parser HTTP (`llhttp/llhttp.wasm`) junto a su propio fichero
// con `import.meta.url`; en el bundle se le da la ruta del paquete original.
const interceptorsEntry = require.resolve('@mswjs/interceptors', { paths: [mswDir] });

function mswBundle() {
  if (!fs.existsSync(outfile)) {
    esbuild.buildSync({
      stdin: {
        // Las dos entradas en un mismo módulo, para que compartan clases (handlers, respuestas).
        contents: "export * from 'msw'; export * from 'msw/node';",
        resolveDir: mswDir,
      },
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node22',
      define: { 'import.meta.url': '__interceptorsUrl' },
      banner: {
        js: `var __interceptorsUrl = ${JSON.stringify(pathToFileURL(interceptorsEntry).href)};`,
      },
      outfile,
      logLevel: 'error',
    });
  }
  return outfile;
}

module.exports = { mswBundle };
