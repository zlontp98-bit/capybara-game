// Собирает всю игру в один файл dist/index.html (его можно открыть и без сервера).
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const js = await build({
  entryPoints: ['client/main.js'], bundle: true, minify: true, write: false,
  format: 'iife', target: 'es2020', legalComments: 'inline',
});
const html = await readFile('client/index.html', 'utf8');
const css = await readFile('client/style.css', 'utf8');
const code = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile('dist/index.html', html.replace('/*CSS*/', () => css).replace('/*JS*/', () => code));
console.log('Готово: dist/index.html');
