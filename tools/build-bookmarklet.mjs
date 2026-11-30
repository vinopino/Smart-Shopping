// Erzeugt js/bookmarklet.js aus tools/bookmarklet-src.js (einmalig vor dem Hochladen ausführen)
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(process.env.ESBUILD_FROM || import.meta.url);
const esbuild = require('esbuild');
const r = await esbuild.build({ entryPoints: [new URL('./bookmarklet-src.js', import.meta.url).pathname], bundle: true, minify: true, format: 'iife', target: 'safari15', write: false, charset: 'utf8' });
const code = r.outputFiles[0].text.trim();
fs.writeFileSync(new URL('../js/bookmarklet.js', import.meta.url), `// Automatisch erzeugt aus tools/bookmarklet-src.js – nicht von Hand bearbeiten\nexport const BOOKMARKLET_SRC = ${JSON.stringify(code)};\n`);
console.log('Bookmarklet:', code.length, 'Zeichen');
