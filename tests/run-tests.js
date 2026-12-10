const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, '.test-dist');
const tscScript = path.join(
  projectRoot,
  'node_modules',
  'typescript',
  'bin',
  'tsc'
);

try {
  fs.rmSync(distDir, { recursive: true, force: true });
  execFileSync(process.execPath, [tscScript, '-p', 'tsconfig.test.json'], {
    cwd: projectRoot,
    stdio: 'inherit',
  });
  execFileSync(
    process.execPath,
    ['--test', path.join('tests', 'appLogic.test.js')],
    {
      cwd: projectRoot,
      stdio: 'inherit',
    }
  );
} finally {
  fs.rmSync(distDir, { recursive: true, force: true });
}
