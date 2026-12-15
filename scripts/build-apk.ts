/**
 * Builds a signed release (or debug) Android APK and copies it into `release/`.
 * Usage: npm run android:apk [-- --debug]
 * Signing credentials are read from ~/.qnsolv/keystore.properties (kept outside the repo).
 */
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const androidDir = path.join(root, 'android');
const isDebug = process.argv.includes('--debug');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };

const javaCandidates = [
  process.env.JAVA_HOME,
  'D:\\Android Studio\\jbr',
  'C:\\Program Files\\Java\\jdk-23',
  'C:\\Program Files\\Java\\jdk-21',
].filter((p): p is string => Boolean(p && existsSync(p)));

const javaHome = javaCandidates[0];
const env: NodeJS.ProcessEnv = {
  ...process.env,
  ...(javaHome ? { JAVA_HOME: javaHome, PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH ?? ''}` } : {}),
};

const sdkCandidates = ['D:\\Android\\SDK', 'D:\\Android-SDK', process.env.ANDROID_HOME].filter(
  (p): p is string => Boolean(p && existsSync(p)),
);
const localProps = path.join(androidDir, 'local.properties');
if (sdkCandidates[0]) {
  // Forward slashes: Java properties files treat backslashes as escapes, which
  // silently mangles paths like D:\Android\SDK into D:AndroidSDK.
  writeFileSync(localProps, `sdk.dir=${sdkCandidates[0].replace(/\\/g, '/')}\n`);
}

const run = (cmd: string, cwd = root) => execSync(cmd, { cwd, env, stdio: 'inherit' });

if (!existsSync(androidDir)) {
  console.error('Android project not found. Run `npx cap add android` first.');
  process.exit(1);
}

console.log(`[build-apk] Building web bundle (v${pkg.version})…`);
run('npm run build');
run('npx cap sync android');

const task = isDebug ? 'assembleDebug' : 'assembleRelease';
console.log(`[build-apk] Running Gradle ${task} using JAVA_HOME=${javaHome ?? 'system'}…`);
run(isDebug ? 'gradlew.bat assembleDebug' : 'gradlew.bat assembleRelease', androidDir);

const builtApk = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  isDebug ? 'debug' : 'release',
  isDebug ? 'app-debug.apk' : 'app-release.apk',
);
if (!existsSync(builtApk)) {
  console.error(`[build-apk] Expected APK at ${builtApk}`);
  process.exit(1);
}

const outDir = path.join(root, 'release');
mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `QnSolv-v${pkg.version}${isDebug ? '-debug' : ''}.apk`);
copyFileSync(builtApk, outFile);
const mb = (statSync(outFile).size / (1024 * 1024)).toFixed(2);
console.log(`[build-apk] Ready: ${outFile} (${mb} MB) · host=${os.hostname()}`);
