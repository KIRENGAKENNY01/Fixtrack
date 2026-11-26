import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { testEnvironment } from './test-environment.js';

/**
 * Applies the committed migrations to the test database before the suite
 * runs, so the tests never depend on a manual preparation step. The Prisma CLI
 * is invoked through Node directly, which avoids shell quirks on Windows.
 */
export default function setup(): void {
  const prismaCli = join(
    import.meta.dirname,
    '..',
    'node_modules',
    'prisma',
    'build',
    'index.js',
  );

  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, ...testEnvironment },
  });
}
