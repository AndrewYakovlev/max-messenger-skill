#!/usr/bin/env node

import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..', '..');
const skillDir = path.join(projectRoot, 'skills', 'max-messenger');
const python = process.env.PYTHON || 'python';
const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const validator = path.join(codexHome, 'skills', '.system', 'skill-creator', 'scripts', 'quick_validate.py');

let tempPyDeps = null;

try {
  const env = { ...process.env, PIP_DISABLE_PIP_VERSION_CHECK: '1' };
  const hasYaml = spawnSync(python, ['-c', 'import yaml'], {
    cwd: projectRoot,
    stdio: 'ignore',
  }).status === 0;

  if (!hasYaml) {
    tempPyDeps = mkdtempSync(path.join(os.tmpdir(), 'max-skill-pydeps-'));
    runPython(['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--target', tempPyDeps, 'PyYAML'], env);
    env.PYTHONPATH = tempPyDeps + (env.PYTHONPATH ? path.delimiter + env.PYTHONPATH : '');
  }

  runPython([validator, skillDir], env);
} finally {
  if (tempPyDeps) {
    rmSync(tempPyDeps, { recursive: true, force: true });
  }
}

function runPython(args, env) {
  const result = spawnSync(python, args, {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
