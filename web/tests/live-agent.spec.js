import {test, expect} from '@playwright/test';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Runs .github/scripts/live-agent.sh, the weekly live agent test's reporter, on records made here.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const workflow = read('.github/workflows/quality.yml');
const GOOD = {'full-plate.foods': 4, 'full-plate.seconds': '9.0', 'full-plate.tokens': 16000, 'one-food.foods': 1, 'one-food.seconds': '4.6', 'one-food.tokens': 3370};
const CHECKS = ['FF-C2', 'FF-R1', 'FF-E1'];

function report(id, values, env = {}) {
  const record = test.info().outputPath('record');
  if (values) fs.writeFileSync(record, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(''));
  const {status, stdout} = spawnSync('bash', [path.join(repo, '.github/scripts/live-agent.sh'), id], {
    encoding: 'utf8', env: {PATH: process.env.PATH, LIVE_AGENT_RECORD: record, ...env},
  });
  return {status, stdout};
}

test('a full record gives one result for each check', () => {
  expect(report('FF-C2', GOOD)).toEqual({status: 0, stdout: 'Both photos gave a food\n'});
  expect(report('FF-R1', GOOD)).toEqual({status: 0, stdout: '::notice title=FF-R1::4.6 seconds\n'});
  expect(report('FF-E1', GOOD)).toEqual({status: 0, stdout: '::notice title=FF-E1::16000 tokens\n'});
});

test('a photo without a food fails FF-C2 alone', () => {
  const record = {...GOOD, 'full-plate.foods': 0};
  expect(report('FF-C2', record)).toEqual({status: 1, stdout: '::error title=FF-C2::no food found on: full-plate\n'});
  expect(report('FF-R1', record).stdout).toBe('::notice title=FF-R1::4.6 seconds\n');
});

test('no answer from a service on one photo leaves all three not measured', () => {
  for (const id of CHECKS) {
    expect(report(id, {...GOOD, unmeasured: 'the AI service answered 529'})).toEqual({status: 0, stdout: `::warning title=${id} not measured::the AI service answered 529\n`});
  }
});

test('a reason recorded for both photos is one annotation', () => {
  fs.writeFileSync(test.info().outputPath('record'), 'unmeasured=no answer\nunmeasured=no answer\n');
  for (const id of CHECKS) expect(report(id, null).stdout).toBe(`::warning title=${id} not measured::no answer\n`);
});

test('no record, or one without the number, is not measured', () => {
  for (const id of CHECKS) {
    const {status, stdout} = report(id, null);
    expect(status).toBe(0);
    expect(stdout).toMatch(new RegExp(`^::warning title=${id} not measured::.+\\n$`));
  }
  expect(report('FF-E1', {'full-plate.foods': 0}).stdout).toContain('::warning title=FF-E1 not measured::');
});

test('a missing key runs no test, spends nothing and replaces an old record', () => {
  for (const [missing, env] of [['ANTHROPIC_API_KEY', {FDC_API_KEY: 'invented'}], ['FDC_API_KEY', {ANTHROPIC_API_KEY: 'invented'}]]) {
    expect(report('run', GOOD, env)).toEqual({status: 0, stdout: `Not run: the secret ${missing} is missing\n`});
    for (const id of CHECKS) expect(report(id, null).stdout).toBe(`::warning title=${id} not measured::the secret ${missing} is missing\n`);
  }
});

test('quality.yml gives the keys to one step on main, never to a pull request', () => {
  expect(/^on:\n((?: .*\n)+)/m.exec(workflow)[1].match(/^ {2}\S.*$/gm)).toEqual(['  schedule:', '  workflow_dispatch:']);
  const [checks, live] = workflow.split(/^ {2}live-agent:$/m);
  expect(checks).not.toContain('secrets.');
  expect(live).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  expect(live).toMatch(/^ {4}environment: live-agent-test$/m);
  expect(live.split(/\n {6}- /).filter(step => step.includes('secrets.'))).toHaveLength(1);
  expect(workflow).not.toContain('continue-on-error');
});

test('the quality page names steps that quality.yml has', () => {
  const cells = [...read('docs/quality-attributes.md').matchAll(/\| quality\.yml \/ (\S+) \/ (.+?) \|$/gm)];
  expect(cells).toHaveLength(7);
  for (const [, job, step] of cells) {
    const body = workflow.split(new RegExp(`^ {2}${job}:$`, 'm'))[1].split(/^ {2}\S+:$/m)[0];
    expect(body).toContain(`- name: ${step}\n`);
  }
});
