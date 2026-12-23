// Рисует иконку приложения моделью из игры: node tools/icon.mjs (нужен Playwright с Chromium).
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/')(process.env.PLAYWRIGHT || 'playwright');
const src = `import * as THREE from 'three'; import { Capy } from './client/capy.js';
window.draw=(size,bg,zoom)=>{const c=document.createElement('canvas');const r=new THREE.WebGLRenderer({canvas:c,antialias:true,alpha:true,preserveDrawingBuffer:true});r.setSize(size,size);
const s=new THREE.Scene();if(bg)s.background=new THREE.Color('#f3b45f');s.add(new THREE.HemisphereLight('#fff2dd','#a87a4a',2.2));const l=new THREE.DirectionalLight('#fff0d8',2.4);l.position.set(2,3,3);s.add(l);
const k=new Capy(1,true);for(let i=0;i<60;i++)k.pose(0,0,0.5,0,6,0,.05);s.add(k.g);const cam=new THREE.PerspectiveCamera(28,1,.1,50);cam.position.set(0,1.35,4.6*zoom);cam.lookAt(.13,.88,.25);r.render(s,cam);return c.toDataURL('image/png')}`;
const js = (await build({ stdin: { contents: src, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife' })).outputFiles[0].text;
const b = await chromium.launch(), p = await b.newPage(); await p.setContent('<body>'); await p.addScriptTag({ content: js });
const save = async (f, ...a) => { const u = await p.evaluate((x) => window.draw(...x), a); mkdirSync(f.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); };
for (const [d, n] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) await save(`android/res/mipmap-${d}/icon.png`, n, true, 1);
await save('android/res/drawable-nodpi/icon_fg.png', 432, false, 1.45);
await b.close();
