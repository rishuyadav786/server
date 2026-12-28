import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const outputDir = path.join(rootDir, '.amplify-hosting');
const computeDir = path.join(outputDir, 'compute', 'default');
const packageJsonPath = path.join(rootDir, 'package.json');
const lockfilePath = path.join(rootDir, 'package-lock.json');

const lockfile = JSON.parse(await readFile(lockfilePath, 'utf8'));
const expressVersion = lockfile.packages?.['node_modules/express']?.version;
if (!expressVersion) {
  throw new Error('Could not determine the locked Express version from package-lock.json');
}

await rm(outputDir, { recursive: true, force: true });
await mkdir(path.join(outputDir, 'static'), { recursive: true });
await mkdir(computeDir, { recursive: true });

await cp(path.join(rootDir, 'src'), path.join(computeDir, 'src'), { recursive: true });
await cp(path.join(rootDir, 'node_modules'), path.join(computeDir, 'node_modules'), { recursive: true });
await cp(packageJsonPath, path.join(computeDir, 'package.json'));

await writeFile(
  path.join(computeDir, 'server.js'),
  [
    "process.env.PORT = '3000';",
    "process.env.DATA_DIR ||= '/tmp/rishubot-data';",
    "process.env.UPLOADS_DIR ||= '/tmp/rishubot-uploads';",
    "await import('./src/index.js');",
    '',
  ].join('\n'),
  'utf8',
);

const manifest = {
  version: 1,
  routes: [
    {
      path: '/*',
      target: {
        kind: 'Compute',
        src: 'default',
      },
    },
  ],
  computeResources: [
    {
      name: 'default',
      runtime: 'nodejs22.x',
      entrypoint: 'server.js',
    },
  ],
  framework: {
    name: 'express',
    version: expressVersion,
  },
};

await writeFile(
  path.join(outputDir, 'deploy-manifest.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf8',
);

console.log(`Amplify Hosting Compute bundle created at ${outputDir}`);
