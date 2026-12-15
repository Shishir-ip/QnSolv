/**
 * Generates all brand assets (web icons + Android launcher icons) from public/icon.svg.
 * Usage: npm run assets:generate
 * Existing files are backed up to %TEMP%/qwenwork/qnsolv-backup/assets/ before being overwritten.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const publicDir = path.join(root, 'public');
const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');
const backupDir = path.join(os.tmpdir(), 'qwenwork', 'qnsolv-backup', 'assets');
const svg = readFileSync(path.join(publicDir, 'icon.svg'));

const render = (size: number) =>
  sharp(svg, { density: (72 * size) / 96 })
    .resize(size, size)
    .png()
    .toBuffer();

const renderRound = async (size: number) => {
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`,
  );
  return sharp(await render(size))
    .composite([{ input: await sharp(mask).png().toBuffer(), blend: 'dest-in' }])
    .png()
    .toBuffer();
};

const renderForeground = async (canvas: number) => {
  const logo = Math.round((canvas * 66) / 108);
  const offset = Math.round((canvas - logo) / 2);
  return sharp({
    create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: await render(logo), top: offset, left: offset }])
    .png()
    .toBuffer();
};

const write = async (rel: string, data: Buffer) => {
  const file = path.join(root, rel);
  if (existsSync(file)) {
    const backup = path.join(backupDir, rel);
    if (!existsSync(backup)) {
      mkdirSync(path.dirname(backup), { recursive: true });
      copyFileSync(file, backup);
      console.log(`[generate-assets] backed up ${rel}`);
    }
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, data);
  console.log(`[generate-assets] wrote ${rel} (${data.length} bytes)`);
};

console.log('[generate-assets] Generating web icons…');
await write('public/icon-192.png', await render(192));
await write('public/icon-512.png', await render(512));
await write('public/icons/logo.svg', svg);
await write('public/icons/favicon-32.png', await render(32));
await write('public/icons/icon-192.png', await render(192));
await write('public/icons/icon-512.png', await render(512));
await write('public/icons/apple-touch-icon.png', await render(180));

const densities = [
  { dir: 'mipmap-mdpi', launcher: 48, foreground: 108 },
  { dir: 'mipmap-hdpi', launcher: 72, foreground: 162 },
  { dir: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
  { dir: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
  { dir: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
];

const adaptiveXml = path.join(resDir, 'mipmap-anydpi-v26', 'ic_launcher.xml');
const hasAdaptive = existsSync(adaptiveXml) && readFileSync(adaptiveXml, 'utf8').includes('ic_launcher_foreground');

console.log('[generate-assets] Generating Android launcher icons…');
for (const { dir, launcher, foreground } of densities) {
  await write(`android/app/src/main/res/${dir}/ic_launcher.png`, await render(launcher));
  await write(`android/app/src/main/res/${dir}/ic_launcher_round.png`, await renderRound(launcher));
  if (hasAdaptive) {
    await write(`android/app/src/main/res/${dir}/ic_launcher_foreground.png`, await renderForeground(foreground));
  }
}

if (hasAdaptive) {
  for (const rel of ['android/app/src/main/res/values/ic_launcher_background.xml', 'android/app/src/main/res/values/colors.xml']) {
    const file = path.join(root, rel);
    if (!existsSync(file)) continue;
    const xml = readFileSync(file, 'utf8');
    const patched = xml.replace(
      /<color name="ic_launcher_background">[^<]*<\/color>/,
      '<color name="ic_launcher_background">#0a0a0a</color>',
    );
    if (patched !== xml) await write(rel, Buffer.from(patched, 'utf8'));
  }
}

console.log('[generate-assets] Verifying output…');
const expected: Array<[string, number]> = [
  ['public/icon-192.png', 192],
  ['public/icon-512.png', 512],
  ['public/icons/favicon-32.png', 32],
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/apple-touch-icon.png', 180],
  ...densities.flatMap(({ dir, launcher, foreground }): Array<[string, number]> => [
    [`android/app/src/main/res/${dir}/ic_launcher.png`, launcher],
    [`android/app/src/main/res/${dir}/ic_launcher_round.png`, launcher],
    ...(hasAdaptive ? [[`android/app/src/main/res/${dir}/ic_launcher_foreground.png`, foreground] as [string, number]] : []),
  ]),
];
for (const [rel, size] of expected) {
  const file = path.join(root, rel);
  const bytes = statSync(file).size;
  const meta = await sharp(file).metadata();
  if (bytes === 0) throw new Error(`Zero-byte file: ${rel}`);
  if (meta.width !== size || meta.height !== size) throw new Error(`Bad dimensions for ${rel}: ${meta.width}x${meta.height} (expected ${size}x${size})`);
  console.log(`[generate-assets] ok ${rel} ${meta.width}x${meta.height} ${bytes} bytes`);
}

const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:href|src|content)="(\/[^"]+\.(?:png|svg|webmanifest))"/g)].map((m) => m[1]);
const manifest = JSON.parse(readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8')) as { icons: Array<{ src: string }> };
for (const icon of manifest.icons) refs.push(icon.src);
for (const ref of new Set(refs)) {
  if (!existsSync(path.join(publicDir, ref))) throw new Error(`Referenced asset missing: ${ref}`);
  console.log(`[generate-assets] reference ok ${ref}`);
}

console.log(`[generate-assets] Done: ${expected.length} images verified, ${new Set(refs).size} references resolved.`);
