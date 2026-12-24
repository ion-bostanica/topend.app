import {test, expect} from '@playwright/test';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Runs the run blocks of database.yml against the real scripts in a temporary folder. A fake docker
// runs each container's own command on the host with fake tools; the last tests use the real images.
test.describe.configure({timeout: 120_000});

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const workflow = read('.github/workflows/database.yml');
const which = name => spawnSync('sh', ['-c', `command -v ${name}`], {encoding: 'utf8'}).stdout.trim();
const docker = which('docker') || 'docker';
const dockerRuns = spawnSync(docker, ['version'], {stdio: 'ignore'}).status === 0;
const DATABASE_IMAGE = /percona\/percona-server-mongodb:\S+/.exec(read('docker-compose.prod.yml'))[0];

const WORD = 'Zyqvorinolexabrumquist';
const KEY = 'aW52ZW50ZWQtZGF0YS1rZXktb2YtMzItYnl0ZXMtMDE=';
const WRONG_KEY = 'YW5vdGhlci1kYXRhLWtleS1vZi0zMi1ieXRlcy0tMDI=';
const ACCESS = {'copy-endpoint': 'https://storage.invented.example', 'copy-bucket': 'invented-bucket', 'copy-access-key': 'inventedaccesskey01', 'copy-secret-key': 'inventedsecretkey02'};
const SECRETS = [KEY, WRONG_KEY, ACCESS['copy-access-key'], ACCESS['copy-secret-key']];
const CONFIRM = 'delete the old database';
const DAY = 24 * 60 * 60;
const archive = day => `topend-202612${String(day).padStart(2, '0')}T033000Z.archive.gz.gpg`;
const sealed = (records, key = KEY) => `sealed ${key}\n${records}\nend\n`;
let root;

const at = (...parts) => path.join(root, ...parts);
const write = (file, text, mode = 0o600) => fs.writeFileSync(at(file), text, {mode});
const text = file => fs.existsSync(at(file)) ? fs.readFileSync(at(file), 'utf8') : '';
const list = folder => fs.readdirSync(at(folder)).sort();
const executable = (name, script) => write(`bin/${name}`, `#!/bin/bash\n${script}\n`, 0o755);
const now = () => Math.floor(Date.now() / 1000);

test.beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'topend-steps-')));
  for (const folder of ['backups', 'backups-readable', 'mongo-readable', 'mongo-encrypted', 'status', 'keys', 'bucket', 'bin', 'tmp']) fs.mkdirSync(at(folder), {mode: 0o700});
  write('mongo', 'The records are in mongo-encrypted.\n');
  write('keys/data-key', `${KEY}\n`);
  for (const [name, value] of Object.entries(ACCESS)) write(`keys/${name}`, `${value}\n`);
  write('status/database-moved', 'moved');

  if (!which('flock')) {
    executable('flock', `shift\nexec perl -MFcntl=:flock -e 'open(my $f, ">>", shift) or die; flock($f, LOCK_EX) or die; exit(system(@ARGV) ? 1 : 0)' "$@"`);
  }
});
test.afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

function useFakeTools() {
  // An option's value never starts a line of its own: each `docker run` is one line of arguments.
  executable('docker', `printf '%s\\n' "docker $(echo "$*" | tr '\\n' ' ')" >> "$ROOT/arguments"
    [ "$1" = run ] || exit 0
    for last in "$@"; do :; done
    if [ "$last" = open ] && [ -e "$ROOT/container-exit" ]; then exit "$(cat "$ROOT/container-exit")"; fi
    case $last in
      fetch|open) exec bash "$REPO/deployment/topend-prove-key.sh" "$last" ;;
      *) exec sh -euc "$(printf %s "$last" | sed "s#/mongo-readable#$ROOT/mongo-readable#g; s#/backups-readable#$ROOT/backups-readable#g")" ;;
    esac`);
  executable('rclone', `echo "rclone $*" >> "$ROOT/arguments"
    env | grep '^RCLONE_CONFIG_COPIES_' | sort > "$ROOT/rclone-environment"
    if [ "$1" = "$(cat "$ROOT/rclone-fails" 2>/dev/null)" ]; then echo "no such luck" >&2; exit 1; fi
    case $1 in lsf) ls -r "$ROOT/bucket" ;; cat) cat "$ROOT/bucket/\${2##*/}" ;; esac`);
  // Like gpg, it writes what it has read before it finds the archive cut.
  executable('gpg', `echo "gpg $*" >> "$ROOT/arguments"
    while [ "$1" != --passphrase-file ]; do shift; done
    IFS= read -r first
    [ "$first" = "sealed $(cat "$2")" ] || { echo "bad session key" >&2; exit 2; }
    last=
    while IFS= read -r line; do last=$line; echo "$line"; done
    [ "$last" = end ]`);
  executable('mongod', 'echo "mongod $*" >> "$ROOT/arguments"; echo forked; exit "$(cat "$ROOT/mongod-exit" 2>/dev/null || echo 0)"');
  executable('mongorestore', `echo "mongorestore $*" >> "$ROOT/arguments"
    for option in "$@"; do case $option in --archive=*) cat "\${option#--archive=}" > "$ROOT/loaded" ;; esac; done
    echo "loaded ${WORD}: 41 documents"
    exit "$(cat "$ROOT/mongorestore-exit" 2>/dev/null || echo 0)"`);
  executable('mongosh', 'echo "mongosh $*" | tr "\\n" " " >> "$ROOT/arguments"; echo 41; grep -q "[a-z]" "$ROOT/loaded" && ! grep -q "^no collections" "$ROOT/loaded"');
}

// A step's own command, with the server's folder turned into the temporary one.
function runStep(name, env) {
  const [, command] = new RegExp(`if: inputs.step == '${name}'\\n[\\s\\S]*?\\n +run: (.+)`).exec(workflow);
  const {status, stdout, stderr} = spawnSync('bash', ['-e', '-c', command.replaceAll('/srv/topend', root).replaceAll('database-steps/', `${repo}/`)], {
    encoding: 'utf8', env: {...process.env, PATH: `${root}/bin:${process.env.PATH}`, ROOT: root, REPO: repo, TMPDIR: at('tmp'), KEYS_DIR: at('keys'), TOPEND_ROOT: root, ...env},
  });
  return {status, output: stdout + stderr};
}
const prove = key => runStep('prove-key', {TOPEND_DATA_KEY_CHECK: key});
const deleteOld = confirm => runStep('delete-old', {CONFIRM: confirm});

function expectNothingPrivate(output) {
  for (const secret of [...SECRETS, WORD]) expect(output).not.toContain(secret);
  expect(output).not.toMatch(/\d/);
}

test.describe('prove-key', () => {
  test.beforeEach(() => {
    useFakeTools();
    write(`bucket/${archive(1)}`, 'an older copy');
    write(`bucket/${archive(2)}`, sealed(WORD));
  });

  test('the saved key opens the newest copy and writes key-proven (R108)', () => {
    const before = now();
    const {status, output} = prove(KEY);
    expect(status, output + text('prove-key.log')).toBe(0);
    expect(output).toBe('prove-key: the saved key opens the newest copy, and its records load\n');
    expect(text('loaded')).toContain(WORD);
    expect(list('status')).toEqual(['database-moved', 'key-proven']);
    expect(Number(text('status/key-proven'))).toBeGreaterThanOrEqual(before);
    expect(Number(text('status/key-proven'))).toBeLessThanOrEqual(now());
    expect(fs.statSync(at('prove-key.log')).mode & 0o777).toBe(0o600);
    expect(text('arguments')).toContain(`rclone cat copies:${ACCESS['copy-bucket']}/${archive(2)}`);
  });

  test('the database gets no network, no disk and not the server’s own key, and no secret is an argument', () => {
    prove(KEY);
    const [fetch, open] = text('arguments').split('\n').filter(line => line.startsWith('docker run')).sort((a, b) => b.includes('fetch') - a.includes('fetch'));
    for (const name of Object.keys(ACCESS)) expect(fetch).toContain(`/keys/${name}:/keys/${name}:ro,z`);
    expect(fetch).not.toMatch(/\/keys:|data-key/);
    expect(open).toContain('--network none --read-only --tmpfs /tmp');
    expect(open).toContain(DATABASE_IMAGE);
    expect(open).not.toContain('/keys');
    expect(open).toContain('-e TOPEND_DATA_KEY_CHECK ');
    for (const secret of SECRETS) expect(text('arguments')).not.toContain(secret);
  });

  test('the storage is asked with the settings of topend-copy.sh', () => {
    const settings = file => read(`deployment/${file}`).match(/^\s*(export )?RCLONE_CONFIG_COPIES_\w+=.+$/gm).map(line => line.trim());
    expect(settings('topend-prove-key.sh')).toEqual(settings('topend-copy.sh'));
    prove(KEY);
    expect(text('rclone-environment')).toContain(`RCLONE_CONFIG_COPIES_SECRET_ACCESS_KEY=${ACCESS['copy-secret-key']}\n`);
  });

  for (const [what, key, prepare, message] of [
    ['a wrong key', WRONG_KEY, () => {}, 'the saved key does not open the newest copy'],
    ['an empty secret', '', () => {}, 'the secret TOPEND_DATA_KEY_CHECK is empty'],
    ['a cut archive with the right key', KEY, () => write(`bucket/${archive(2)}`, sealed(WORD).slice(0, -5)), 'the copy is damaged'],
    ['a listing that fails', KEY, () => write('rclone-fails', 'lsf'), 'could not be fetched'],
    ['a download that fails', KEY, () => write('rclone-fails', 'cat'), 'could not be fetched'],
    ['an empty bucket', KEY, () => { for (const name of list('bucket')) fs.rmSync(at('bucket', name)); }, 'could not be fetched'],
    ['a database that does not start', KEY, () => write('mongod-exit', '1'), 'did not start'],
    ['a database container that does not start', KEY, () => write('container-exit', '125'), 'did not start'],
    ['a dump that does not load', KEY, () => write('mongorestore-exit', '1'), 'does not load'],
    ['a dump without collections', KEY, () => write(`bucket/${archive(2)}`, sealed('no collections')), 'holds no TopEnd collections'],
    ['records that have not moved', KEY, () => fs.rmSync(at('status/database-moved')), 'not in the encrypted database yet'],
  ]) {
    test(`${what} fails and writes no proof`, () => {
      prepare();
      const {status, output} = prove(key);
      expect(status).not.toBe(0);
      expect(output).toContain(message);
      expectNothingPrivate(output);
      expect(list('status')).not.toContain('key-proven');
      expect(list('status')).not.toContain('key-proven.new');
    });
  }

  test('a cut archive is loaded into no database', () => {
    write(`bucket/${archive(2)}`, sealed(WORD).slice(0, -5));
    prove(KEY);
    expect(text('arguments')).not.toMatch(/^mongorestore/m);
  });

  test('a later drill keeps the time of the first proof, also when it fails', () => {
    write('status/key-proven', '1700000000\n');
    expect(prove(KEY).status).toBe(0);
    expect(prove(WRONG_KEY).status).not.toBe(0);
    expect(text('status/key-proven')).toBe('1700000000\n');
  });

  test('its output holds no key, record or number', () => {
    expectNothingPrivate(prove(KEY).output);
  });
});

const OLD = ['mongo-readable', 'backups-readable'];

function fillFolders() {
  for (const folder of [...OLD, 'mongo-encrypted']) {
    fs.mkdirSync(at(folder, 'journal'));
    write(`${folder}/journal/log`, WORD);
    write(`${folder}/.lock`, WORD);
    write(`${folder}/..odd`, WORD);
  }
  write(`backups/${archive(2)}`, 'encrypted');
}
const provenDaysAgo = days => write('status/key-proven', `${now() - days * DAY}\n`);

function expectOnlyTheOldDataGone() {
  for (const folder of OLD) expect(list(folder)).toEqual([]);
  expect(list('mongo-encrypted')).toEqual(['..odd', '.lock', 'journal']);
  expect(text('mongo-encrypted/journal/log')).toBe(WORD);
  expect(list('backups')).toEqual([archive(2)]);
  expect(list('status')).toEqual(['database-moved', 'key-proven']);
}

test.describe('delete-old', () => {
  test.beforeEach(() => {
    useFakeTools();
    fillFolders();
  });

  test('a proof of seven days empties both folders and leaves the encrypted database and backups alone (R108)', () => {
    provenDaysAgo(7);
    const {status, output} = deleteOld(CONFIRM);
    expect(status, output + text('delete-old.log')).toBe(0);
    expect(output).toBe('delete-old: the old database and the readable backups are deleted\n');
    expectOnlyTheOldDataGone();
    const run = text('arguments');
    expect(run).toContain('--network none');
    expect(run.match(/ -v /g)).toHaveLength(2);
    expect(run).not.toContain('mongo-encrypted');
    expect(deleteOld(CONFIRM).status).toBe(0);
  });

  for (const [what, confirm, prepare, message] of [
    ['no proof', CONFIRM, () => {}, 'has not opened a copy yet'],
    ['an empty proof', CONFIRM, () => write('status/key-proven', ''), 'has not opened a copy yet'],
    ['a proof of one empty line', CONFIRM, () => write('status/key-proven', '\n'), 'cannot be read'],
    ['a proof of NUL bytes', CONFIRM, () => write('status/key-proven', '\0\0\0'), 'cannot be read'],
    ['a proof of eight days with NUL bytes in it', CONFIRM, () => write('status/key-proven', `${now() - 8 * DAY}\0\0\n`), 'cannot be read'],
    ['a proof that is no time', CONFIRM, () => write('status/key-proven', 'yes\n'), 'cannot be read'],
    ['a proof of six days', CONFIRM, () => provenDaysAgo(6), 'less than seven days old'],
    ['a proof a minute short of seven days', CONFIRM, () => write('status/key-proven', `${now() - 7 * DAY + 60}\n`), 'less than seven days old'],
    ['a proof from the future', CONFIRM, () => provenDaysAgo(-8), 'less than seven days old'],
    ['no confirmation', '', () => provenDaysAgo(8), 'the confirmation must read'],
    ['another confirmation', 'Delete the old database', () => provenDaysAgo(8), 'the confirmation must read'],
    ['a confirmation that is a command', '$(delete the old database)', () => provenDaysAgo(8), 'the confirmation must read'],
    ['records that have not moved', CONFIRM, () => { provenDaysAgo(8); fs.rmSync(at('status/database-moved')); }, 'not in the encrypted database yet'],
    ['an old database that is not set aside', CONFIRM, () => { provenDaysAgo(8); fs.rmSync(at('mongo')); fs.mkdirSync(at('mongo')); }, 'not set aside yet'],
    ['a readable backup that is not set aside', CONFIRM, () => { provenDaysAgo(8); write('backups/topend-20261201T033000Z.archive.gz', WORD); }, 'not set aside yet'],
  ]) {
    test(`${what}: it refuses and deletes nothing`, () => {
      prepare();
      const {status, output} = deleteOld(confirm);
      expect(status).not.toBe(0);
      expect(output).toContain('nothing deleted');
      expect(output).toContain(message);
      expectNothingPrivate(output);
      expect(text('arguments')).toBe('');
      for (const folder of [...OLD, 'mongo-encrypted']) expect(list(folder)).toEqual(['..odd', '.lock', 'journal']);
    });
  }

  test('a deletion that fails says so', () => {
    provenDaysAgo(7);
    executable('docker', `echo ${WORD} 41; exit 1`);
    const {status, output} = deleteOld(CONFIRM);
    expect(status).not.toBe(0);
    expect(output).toContain('could not be deleted completely');
    expectNothingPrivate(output);
  });
});

test('database.yml starts by hand only, from main only, and never checks out over production', () => {
  const lines = workflow.split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
  expect(/^on:\n((?: .*\n)+)/m.exec(lines)[1].match(/^ {2}\S.*$/gm)).toEqual(['  workflow_dispatch:']);
  expect(/^jobs:\n([\s\S]+)/m.exec(lines)[1].match(/^ {2}\S.*$/gm)).toHaveLength(1);
  expect(lines).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  expect(lines).toMatch(/environment:\n +name: Production\n/);
  const checkouts = lines.split('actions/checkout@').slice(1);
  expect(checkouts).toHaveLength(1);
  for (const checkout of checkouts) expect(checkout.split(/\n +- /)[0]).toMatch(/^ +path: \S+$/m);
  expect(lines).not.toMatch(/docker compose|docker-compose/);
  for (const [, command] of lines.matchAll(/ run: (.+)/g)) {
    expect(command).toMatch(/^flock -o \/srv\/topend\/backup\.lock bash /);
    expect(command).not.toContain('${{');
  }
});

test('the privacy page names the encrypted copies in the owner’s Oracle storage (R101)', () => {
  expect(read('web/privacy.html')).toMatch(/Encrypted copies of the backups lie in the owner's own Oracle storage/);
});

test('the runbook has no command that writes or reads a readable backup', () => {
  const blocks = [...read('deployment/README.md').matchAll(/^ *```bash\n([\s\S]*?)^ *```/gm)].map(([, block]) => block);
  expect(blocks.length).toBeGreaterThan(5);
  for (const block of blocks) {
    expect(block).not.toMatch(/\.archive\.gz(?!\.gpg)/);
    if (/mongorestore/.test(block)) expect(block).toContain('--decrypt');
    expect(block).not.toMatch(/mongodump/);
  }
});

// The images production runs, with a folder for the bucket.
test.describe('in the real images', () => {
  test.skip(!dockerRuns, 'needs a running Docker');

  const seal = records => spawnSync(docker, ['run', '--rm', '--network', 'none', '--user', '0:0', '--entrypoint', '/bin/sh', DATABASE_IMAGE, '-euc', `
    mkdir /tmp/db /tmp/gnupg; chmod 700 /tmp/gnupg; echo ${KEY} > /tmp/key
    mongod --fork --logpath /tmp/mongod.log --dbpath /tmp/db >&2
    mongosh --quiet --eval '${records}' >&2
    mongodump --quiet --db topend --gzip --archive=/tmp/dump >&2
    gpg --batch --quiet --homedir /tmp/gnupg --pinentry-mode loopback --passphrase-file /tmp/key --symmetric --cipher-algo AES256 --s2k-count 65011712 < /tmp/dump`], {maxBuffer: 64 * 1024 * 1024});

  test.beforeEach(() => executable('docker', `if [ "$1" = run ]; then shift; set -- run -v "$ROOT/bucket:/bucket:ro" -e COPY_TARGET=/bucket "$@"; fi\nexec ${docker} "$@"`));

  test('the right key proves the copy; a wrong key and a cut archive do not', () => {
    const made = seal(`db.getSiblingDB("topend").meals.insertOne({name: "${WORD}"})`);
    expect(made.status, String(made.stderr)).toBe(0);
    write(`bucket/${archive(1)}`, 'an older copy');
    write(`bucket/${archive(2)}`, made.stdout);

    const wrong = prove(WRONG_KEY);
    expect(wrong.status).not.toBe(0);
    expect(wrong.output).toContain('the saved key does not open the newest copy');
    write(`bucket/${archive(2)}`, made.stdout.subarray(0, made.stdout.length - 20));
    const cut = prove(KEY);
    expect(cut.status).not.toBe(0);
    expect(cut.output).toContain('the copy is damaged');
    expect(list('status')).toEqual(['database-moved']);

    write(`bucket/${archive(2)}`, made.stdout);
    const right = prove(KEY);
    expect(right.status, right.output + text('prove-key.log')).toBe(0);
    expect(list('status')).toEqual(['database-moved', 'key-proven']);
    for (const {output} of [wrong, cut, right]) expectNothingPrivate(output);
    expect(text('prove-key.log')).not.toContain(WORD);
  });

  test('a file of the database’s own user is deleted too', () => {
    fillFolders();
    provenDaysAgo(7);
    const owned = spawnSync(docker, ['run', '--rm', '--user', '0:0', '-v', `${at('mongo-readable')}:/old`, '--entrypoint', '/bin/sh', DATABASE_IMAGE, '-euc', 'mkdir -m 700 /old/owned; echo old > /old/owned/file; chown -R 1001 /old/owned']);
    expect(owned.status).toBe(0);
    const {status, output} = deleteOld(CONFIRM);
    expect(status, output + text('delete-old.log')).toBe(0);
    expectOnlyTheOldDataGone();
  });
});
