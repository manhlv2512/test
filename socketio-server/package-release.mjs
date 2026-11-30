import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

const rootDir = process.cwd();
const packageJson = JSON.parse(
  await readFile(path.join(rootDir, 'package.json'), 'utf8'),
);
const releaseName = `${packageJson.name}-${packageJson.version}`;
const releaseDir = path.join(rootDir, 'release');
const stagingDir = path.join(releaseDir, releaseName);
const archivePath = path.join(releaseDir, `${releaseName}.tgz`);
const checksumPath = `${archivePath}.sha256`;

await mkdir(releaseDir, { recursive: true });
await rm(stagingDir, { recursive: true, force: true });
await rm(archivePath, { force: true });
await rm(checksumPath, { force: true });
await mkdir(path.join(stagingDir, 'dist'), { recursive: true });

for (const file of ['server.js', 'server.js.map']) {
  await copyFile(
    path.join(rootDir, 'dist', file),
    path.join(stagingDir, 'dist', file),
  );
}
await copyFile(
  path.join(rootDir, 'docker-compose.yml'),
  path.join(stagingDir, 'docker-compose.yml'),
);
await copyFile(
  path.join(rootDir, '.env.example'),
  path.join(stagingDir, '.env.example'),
);

const serverBuffer = await readFile(path.join(stagingDir, 'dist', 'server.js'));
const serverSha256 = createHash('sha256').update(serverBuffer).digest('hex');
const manifest = {
  name: packageJson.name,
  version: packageJson.version,
  builtAt: new Date().toISOString(),
  runtime: 'node >= 20',
  entrypoint: 'dist/server.js',
  serverSha256,
};
await writeFile(
  path.join(stagingDir, 'manifest.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf8',
);

const tar = spawnSync(
  'tar',
  ['-czf', archivePath, '-C', releaseDir, releaseName],
  { stdio: 'inherit' },
);
if (tar.status !== 0) {
  process.exit(tar.status || 1);
}

const archiveBuffer = await readFile(archivePath);
const archiveSha256 = createHash('sha256').update(archiveBuffer).digest('hex');
await writeFile(
  checksumPath,
  `${archiveSha256}  ${path.basename(archivePath)}\n`,
  'utf8',
);
await rm(stagingDir, { recursive: true, force: true });

console.log(`Offline release: ${archivePath}`);
console.log(`Checksum:       ${checksumPath}`);
