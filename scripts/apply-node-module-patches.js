#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');

function patchPackageJson(packageName, mutate) {
  const packagePath = path.join(root, 'node_modules', packageName, 'package.json');
  if (!fs.existsSync(packagePath)) {
    console.warn(`[patch-node-modules] ${packageName} not installed; skipping.`);
    return;
  }
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
  mutate(pkg);
  fs.writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`[patch-node-modules] patched ${packageName}/package.json`);
}

function patchNativeArchGuard(packageName) {
  patchPackageJson(packageName, (pkg) => {
    pkg.scripts = pkg.scripts || {};
    pkg.scripts.preinstall =
      `node ../../scripts/verify-native-arch.js || ` +
      `(echo '[nativeArch] ${packageName} install BLOCKED: arch mismatch (see fix above)' && exit 1)`;
  });
}

function patchElectronInstaller() {
  const installPath = path.join(root, 'node_modules', 'electron', 'install.js');
  if (!fs.existsSync(installPath)) {
    console.warn('[patch-node-modules] electron/install.js not installed; skipping.');
    return;
  }

  let source = fs.readFileSync(installPath, 'utf8');
  if (source.includes("await import('@electron/get')")) {
    console.log('[patch-node-modules] electron/install.js already patched');
    return;
  }

  source = source.replace(
    "const { downloadArtifact } = require('@electron/get');\n\nconst { extract } = require('@electron-internal/extract-zip');\n\n",
    '',
  );

  source = source.replace(
    `// downloads if not cached
downloadArtifact({
  version,
  artifactName: 'electron',
  force: process.env.force_no_cache === 'true',
  cacheRoot: process.env.electron_config_cache,
  checksums:
    process.env.electron_use_remote_checksums || process.env.npm_config_electron_use_remote_checksums
      ? undefined
      : require('./checksums.json'),
  platform,
  arch
})
  .then(extractFile)
  .catch((err) => {
    console.error(err.stack);
    process.exit(1);
  });`,
    `(async () => {
  const { downloadArtifact } = await import('@electron/get');
  const { extract } = await import('@electron-internal/extract-zip');

  // downloads if not cached
  return downloadArtifact({
    version,
    artifactName: 'electron',
    force: process.env.force_no_cache === 'true',
    cacheRoot: process.env.electron_config_cache,
    checksums:
      process.env.electron_use_remote_checksums || process.env.npm_config_electron_use_remote_checksums
        ? undefined
        : require('./checksums.json'),
    platform,
    arch
  }).then((zipPath) => extractFile(zipPath, extract));
})()
  .catch((err) => {
    console.error(err.stack);
    process.exit(1);
  });`,
  );

  source = source.replace('function extractFile(zipPath) {', 'function extractFile(zipPath, extract) {');
  fs.writeFileSync(installPath, source);
  console.log('[patch-node-modules] patched electron/install.js');
}

patchNativeArchGuard('better-sqlite3');
patchNativeArchGuard('keytar');
patchElectronInstaller();
