import {test, expect} from '@playwright/test';
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Runs the ExecStart lines of the two systemd units against the real scripts in a temporary folder:
// `docker compose run` becomes the service's script, mongodump is fake, gpg and rclone are real and
// the bucket is a folder. gpg and rclone are the host's, else those of the images production runs.
test.describe.configure({timeout: 120_000});

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const compose = read('docker-compose.prod.yml');
const deploy = read('.github/workflows/deploy.yml');
const service = name => new RegExp(`^  ${name}:\\n((?:    .*\\n|\\n)+)`, 'm').exec(compose)[1];
const image = name => /^ {4}image: (.+)$/m.exec(service(name))[1];
const which = name => spawnSync('sh', ['-c', `command -v ${name}`], {encoding: 'utf8'}).stdout.trim();
const docker = which('docker') || 'docker';
const dockerRuns = spawnSync(docker, ['version'], {stdio: 'ignore'}).status === 0;

const WORD = 'Zyqvorinolexabrumquist';
const KEY = 'aW52ZW50ZWQtZGF0YS1rZXktb2YtMzItYnl0ZXMtMDE=';
const ACCESS = {'copy-endpoint': 'https://storage.invented.example', 'copy-bucket': 'invented-bucket', 'copy-access-key': 'inventedaccesskey01', 'copy-secret-key': 'inventedsecretkey02'};
const SECRETS = [KEY, ACCESS['copy-access-key'], ACCESS['copy-secret-key']];
const PASSWORD = 'inventedpassword03';
const DUMP = `echo ${WORD}`;
const archive = day => `topend-202612${String(day).padStart(2, '0')}T033000Z.archive.gz.gpg`;
const FOLDERS = ['backups', 'backups-readable', 'mongo-readable', 'mongo-encrypted', 'erase', 'status', 'keys', 'bucket', 'bin', 'tmp', 'gnupg'];
let root;

const at = (...parts) => path.join(root, ...parts);
const write = (file, text, mode = 0o600) => fs.writeFileSync(at(file), text, {mode});
const list = folder => fs.readdirSync(at(folder)).filter(name => name !== 'backup.log').sort();
const text = file => fs.existsSync(at(file)) ? fs.readFileSync(at(file), 'utf8') : '';
const executable = (name, script) => write(`bin/${name}`, `#!/bin/sh\n${script}\n`, 0o755);

test.beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'topend-backup-')));
  for (const folder of FOLDERS) fs.mkdirSync(at(folder), {mode: 0o700});
  fs.chmodSync(at('erase'), 0o1777);
  write('keys/data-key', `${KEY}\n`);
  for (const [name, value] of Object.entries(ACCESS)) write(`keys/${name}`, `${value}\n`);

  const run = `${docker} run --rm -i -v "${root}:${root}"`;
  const gpg = which('gpg') || `${run} --user 0:0 --entrypoint gpg ${image('backup')}`;
  const rclone = which('rclone') || `${run} --user ${process.getuid()}:${process.getgid()} -e HOME=/tmp ${image('copy-backups')}`;
  executable('gpg', `echo "gpg $*" >> "$ROOT/arguments"\nexec ${gpg} "$@"`);
  executable('rclone', `echo "rclone $*" >> "$ROOT/arguments"
    if [ "$1" = "$(cat "$ROOT/rclone-fails" 2>/dev/null)" ]; then echo "no such luck" >&2; exit 1; fi
    exec ${rclone} "$@"`);
  executable('mongodump', `echo "mongodump $*" >> "$ROOT/arguments"\n. "$ROOT/dump"`);
  executable('docker', `echo "docker $*" >> "$ROOT/arguments"
    while [ "$1" != --no-deps ]; do shift; done
    shift
    service=$1; shift
    echo "start $service $*" >> "$ROOT/order"
    case $service in
      backup) sh "$REPO/deployment/topend-backup.sh" ;;
      erase-backups) sh "$REPO/deployment/topend-erase.sh" ;;
      copy-backups) sh "$REPO/deployment/topend-copy.sh" "$@" ;;
    esac
    result=$?
    echo "end $service $*" >> "$ROOT/order"
    exit $result`);
  if (!which('flock')) {
    executable('flock', `shift\nexec perl -MFcntl=:flock -e 'open(my $f, ">>", shift) or die; flock($f, LOCK_EX) or die; exit(system(@ARGV) ? 1 : 0)' "$@"`);
  }
});
test.afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

const environment = () => ({...process.env, PATH: `${root}/bin:${process.env.PATH}`, ROOT: root, REPO: repo, TMPDIR: at('tmp'), BACKUPS_DIR: at('backups'), MARKERS_DIR: at('erase'),
  STATUS_DIR: at('status'), KEYS_DIR: at('keys'), BACKUPS_READABLE_DIR: at('backups-readable'), MONGO_READABLE_DIR: at('mongo-readable'), MONGO_ENCRYPTED_DIR: at('mongo-encrypted'),
  COPY_TARGET: at('bucket'), TOPEND_DB_PASSWORD: PASSWORD});

// The unit's own command, with the server's paths turned into the temporary folder's.
function start(unit, dump = DUMP) {
  write('dump', `${dump}\n`);
  const command = /^ExecStart=(.+)$/m.exec(read(`deployment/topend-${unit}.service`))[1]
    .replaceAll('/usr/bin/flock', 'flock').replaceAll('/bin/docker', 'docker').replaceAll('/srv/topend', root);
  const child = spawn('sh', ['-c', command], {env: environment(), stdio: ['ignore', 'pipe', 'pipe']});
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  return new Promise(ok => child.on('close', status => ok({status, output})));
}

function open(file, key = KEY) {
  write('tmp/key', `${key}\n`);
  const {status, stdout} = spawnSync(at('bin/gpg'), ['--batch', '--quiet', '--homedir', at('gnupg'), '--pinentry-mode', 'loopback', '--passphrase-file', at('tmp/key'), '--decrypt', at(file)], {encoding: 'utf8', env: environment()});
  return {status, stdout};
}

function filesWith(word, folder = root) {
  return fs.readdirSync(folder, {withFileTypes: true}).flatMap(entry => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return filesWith(word, file);
    return entry.isFile() && file !== at('dump') && fs.readFileSync(file, 'latin1').includes(word) ? [file] : [];
  });
}

const HOLD = `${DUMP}; : > "$ROOT/dumping"; while [ ! -e "$ROOT/go" ]; do sleep 0.1; done`;
const dumping = () => expect.poll(() => fs.existsSync(at('dumping')), {timeout: 30_000}).toBe(true);

test('a daily backup is one encrypted archive, copied outside, that only the key opens, and its text is in no file (R101, R107)', async () => {
  const run = start('backup', HOLD);
  await dumping();
  expect(filesWith(WORD)).toEqual([]);
  write('go', '');
  const {status, output} = await run;
  expect(status, output + text('backups/backup.log')).toBe(0);
  const [name, ...others] = list('backups');
  expect(others).toEqual([]);
  expect(name).toMatch(/^topend-\d{8}T\d{6}Z\.archive\.gz\.gpg$/);
  expect(filesWith(WORD)).toEqual([]);
  expect(open(`backups/${name}`)).toEqual({status: 0, stdout: `${WORD}\n`});
  const refused = open(`backups/${name}`, 'another-key');
  expect(refused.status).not.toBe(0);
  expect(refused.stdout).toBe('');
  expect(list('bucket')).toEqual([name]);
  expect(fs.readFileSync(at('bucket', name)).equals(fs.readFileSync(at('backups', name)))).toBe(true);
  expect(list('status')).toEqual(['last-copy']);
  expect(list('tmp')).toEqual(['key']);
  expect(fs.statSync(at('backups/backup.log')).mode & 0o777).toBe(0o600);
});

for (const [what, prepare] of [
  ['a dump that fails half-way', () => `${DUMP}; exit 1`],
  ['an encryption that fails', () => { executable('gpg', 'cat > /dev/null; echo half; exit 2'); return DUMP; }],
]) {
  test(`${what} leaves no archive and no half-written file, copies nothing and fails the run`, async () => {
    const {status, output} = await start('backup', prepare());
    expect(status).not.toBe(0);
    expect(output).toContain('no backup written');
    expect(list('backups')).toEqual([]);
    expect(list('bucket')).toEqual([]);
    expect(list('status')).toEqual([]);
    expect(list('tmp')).toEqual([]);
  });
}

test('the eighth daily backup deletes the oldest archive, on the server and in the bucket', async () => {
  for (let day = 1; day <= 7; day++) for (const folder of ['backups', 'bucket']) write(`${folder}/${archive(day)}`, 'old');
  write(`backups/${archive(8)}.part`, 'half');
  const {status, output} = await start('backup');
  expect(status, output).toBe(0);
  for (const folder of ['backups', 'bucket']) {
    expect(list(folder)).toHaveLength(7);
    expect(list(folder).slice(0, 6)).toEqual([2, 3, 4, 5, 6, 7].map(archive));
  }
});

test('an empty server with one new archive deletes no copy while the bucket holds seven or fewer', async () => {
  const kept = [1, 2, 3, 4, 5, 6].map(archive);
  for (const name of kept) write(`bucket/${name}`, 'old');
  const {status, output} = await start('backup');
  expect(status, output).toBe(0);
  expect(list('backups')).toHaveLength(1);
  expect(list('bucket')).toEqual([...kept, ...list('backups')]);
});

test('a failed upload deletes no copy, leaves last-copy as it was and fails the run; the next run brings both archives', async () => {
  const kept = [1, 2, 3, 4, 5, 6, 7, 8].map(archive);
  for (const name of kept) write(`bucket/${name}`, 'old');
  write('status/last-copy', 'before');
  write('rclone-fails', 'copy');
  const {status, output} = await start('backup');
  expect(status).not.toBe(0);
  expect(output).toContain('the backup could not be copied');
  expect(list('bucket')).toEqual(kept);
  expect(text('status/last-copy')).toBe('before');
  const [missed] = list('backups');
  fs.rmSync(at('rclone-fails'));
  await new Promise(ok => setTimeout(ok, 1100));
  expect((await start('backup')).status).toBe(0);
  expect(list('bucket')).toHaveLength(7);
  expect(list('bucket')).toContain(missed);
  expect(text('status/last-copy')).not.toBe('before');
});

// What a server holds when the owner erases: archives with both name endings, a half-written file,
// readable backups, both database folders and older copies.
function beforeAnErase({moved}) {
  write(`backups/${archive(1)}`, 'old');
  write('backups/topend-20261202T033000Z.archive.gz', WORD);
  write('backups/topend-20261203T033000Z.archive.gz.part', WORD);
  write('backups-readable/topend-20261130T033000Z.archive.gz', WORD);
  for (const folder of ['mongo-readable', 'mongo-encrypted']) {
    fs.mkdirSync(at(folder, 'journal'));
    write(`${folder}/journal/log`, folder);
    write(`${folder}/.lock`, folder);
  }
  for (const day of [1, 2]) write(`bucket/${archive(day)}`, 'old');
  write('erase/first.marker', '');
  if (moved) write('status/database-moved', 'moved');
}

for (const [moved, emptied, kept] of [[true, 'mongo-readable', 'mongo-encrypted'], [false, 'mongo-encrypted', 'mongo-readable']]) {
  test(`an erase ${moved ? 'after' : 'before'} the move leaves one archive on the server and one in the bucket, empties ${emptied} and the readable backups, and keeps ${kept} (R107, R108${moved ? ', AE3' : ''})`, async () => {
    beforeAnErase({moved});
    if (!moved) fs.mkdirSync(at('mongo'));
    const {status, output} = await start('erase', `${DUMP}; : > "$MARKERS_DIR/second.marker"`);
    expect(status, output).toBe(0);
    expect(list('backups')).toHaveLength(1);
    expect(list('bucket')).toEqual(list('backups'));
    expect(open(`backups/${list('backups')[0]}`).stdout).toBe(`${WORD}\n`);
    expect(list('backups-readable')).toEqual([]);
    expect(list(emptied)).toEqual([]);
    expect(list(kept)).toEqual(['.lock', 'journal']);
    expect(filesWith(WORD)).toEqual([]);
    expect(list('erase')).toEqual(['second.marker']);
    expect(list('status')).toEqual(moved ? ['database-moved', 'last-copy'] : ['last-copy']);
  });
}

for (const verb of ['copy', 'lsf', 'deletefile']) {
  test(`an erase whose copy step fails at ${verb} keeps the marker, and the next try finishes it`, async () => {
    beforeAnErase({moved: true});
    write('rclone-fails', verb);
    expect((await start('erase')).status).not.toBe(0);
    expect(list('erase')).toEqual(['first.marker']);
    expect(list('bucket')).toEqual(expect.arrayContaining([1, 2].map(archive)));
    fs.rmSync(at('rclone-fails'));
    const {status, output} = await start('erase');
    expect(status, output).toBe(0);
    expect(list('backups')).toHaveLength(1);
    expect(list('bucket')).toEqual(list('backups'));
    expect(list('erase')).toEqual([]);
  });
}

test('an erase after the move is not done while the old database is not set aside (R108)', async () => {
  beforeAnErase({moved: true});
  fs.mkdirSync(at('mongo'));
  expect((await start('erase')).status).not.toBe(0);
  expect(list('erase')).toEqual(['first.marker']);
  fs.rmdirSync(at('mongo'));
  write('mongo', 'The records are in mongo-encrypted.\n');
  const {status, output} = await start('erase');
  expect(status, output).toBe(0);
  expect(list('erase')).toEqual([]);
});

test('a start with no marker replaces and copies nothing', async () => {
  for (const folder of ['backups', 'bucket']) for (const day of [1, 2]) write(`${folder}/${archive(day)}`, 'old');
  expect((await start('erase')).status).toBe(0);
  for (const folder of ['backups', 'bucket']) expect(list(folder)).toEqual([1, 2].map(archive));
  expect(text('arguments')).not.toMatch(/^(mongodump|rclone)/m);
});

test('a daily run that starts during a replacement waits until its copy is done', async () => {
  write('erase/first.marker', '');
  const erase = start('erase', HOLD);
  await dumping();
  const daily = start('backup', HOLD);
  await new Promise(ok => setTimeout(ok, 1000));
  expect(text('order')).toBe('start erase-backups \n');
  write('go', '');
  expect((await erase).status).toBe(0);
  expect((await daily).status).toBe(0);
  expect(text('order').trim().split('\n').map(line => line.trim())).toEqual(['start erase-backups', 'end erase-backups', 'start copy-backups replace', 'end copy-backups replace',
    'start backup', 'end backup', 'start copy-backups daily', 'end copy-backups daily']);
});

test('rclone gets the storage access from its environment; no secret is in an output, an argument or the compose file (R101)', async () => {
  executable('rclone', `echo "rclone $*" >> "$ROOT/arguments"
    env | grep '^RCLONE_CONFIG_COPIES_' | sort > "$ROOT/rclone-environment"
    case $1 in lsf) cd "$BACKUPS_DIR" && ls topend-*.gpg ;; esac`);
  write('erase/first.marker', '');
  write('dump', `${DUMP}\n`);
  const env = {...environment(), COPY_TARGET: ''};
  let output = '';
  for (const args of [['topend-erase.sh'], ['topend-copy.sh', 'replace'], ['topend-backup.sh'], ['topend-copy.sh', 'daily']]) {
    const run = spawnSync('sh', [path.join(repo, 'deployment', args[0]), ...args.slice(1)], {encoding: 'utf8', env});
    expect(run.status, run.stderr).toBe(0);
    output += run.stdout + run.stderr;
  }
  expect(text('rclone-environment').trim().split('\n')).toEqual([
    `RCLONE_CONFIG_COPIES_ACCESS_KEY_ID=${ACCESS['copy-access-key']}`,
    `RCLONE_CONFIG_COPIES_ENDPOINT=${ACCESS['copy-endpoint']}`,
    'RCLONE_CONFIG_COPIES_FORCE_PATH_STYLE=true',
    'RCLONE_CONFIG_COPIES_NO_CHECK_BUCKET=true',
    'RCLONE_CONFIG_COPIES_PROVIDER=Other',
    'RCLONE_CONFIG_COPIES_REGION=eu-frankfurt-1',
    `RCLONE_CONFIG_COPIES_SECRET_ACCESS_KEY=${ACCESS['copy-secret-key']}`,
    'RCLONE_CONFIG_COPIES_TYPE=s3',
  ]);
  expect(text('arguments')).toContain(`copies:${ACCESS['copy-bucket']}`);
  expect(text('arguments')).toMatch(/^gpg /m);
  for (const secret of [...SECRETS, PASSWORD]) {
    expect(output).not.toContain(secret);
    expect(text('arguments')).not.toContain(secret);
    expect(text('backups/backup.log')).not.toContain(secret);
  }
  expect(compose).not.toMatch(/TOPEND_DATA_KEY|TOPEND_COPY/);
  expect(/<<EOF([\s\S]+?)\n +EOF/.exec(deploy)[1]).not.toMatch(/TOPEND_DATA_KEY|TOPEND_COPY/);
});

test('the backup services run as root of the container, and the api reads the time of the last copy', () => {
  for (const name of ['backup', 'erase-backups', 'copy-backups']) expect(service(name)).toContain('user: "0:0"');
  for (const name of Object.keys(ACCESS)) expect(service('copy-backups')).toContain(`/keys/${name}:/keys/${name}:ro,z`);
  expect(service('copy-backups')).not.toMatch(/\/keys:|data-key/);
  expect(service('api')).toContain('/status:/status:ro,z');
  expect(service('api')).toContain('TOPEND_BACKUP_STATUS_DIR: /status');
  expect(deploy).toContain(image('copy-backups'));
});

// The run block of one step of deploy.yml.
function step(name) {
  const [, block] = new RegExp(`- name: ${name}\\n[\\s\\S]*?run: \\|\\n((?: {10}.*\\n|\\n)+)`).exec(deploy);
  return block.replace(/^ {10}/gm, '').replaceAll('/srv/topend', root);
}
const bash = (script, env = {}) => spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], {encoding: 'utf8', env: {...environment(), ...env}});

test('a deploy stops when a storage secret is missing, and writes all of them to files of mode 600', () => {
  const secrets = {TOPEND_DATA_KEY: KEY, TOPEND_COPY_ENDPOINT: 'endpoint', TOPEND_COPY_BUCKET: 'bucket', TOPEND_COPY_ACCESS_KEY: 'access', TOPEND_COPY_SECRET_KEY: 'secret'};
  const others = Object.fromEntries(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'TOPEND_OWNER_SUB', 'MONGO_ROOT_PASSWORD', 'TOPEND_DB_PASSWORD', 'FDC_API_KEY', 'ANTHROPIC_API_KEY'].map(name => [name, 'set']));
  const all = {...others, ...secrets, SPRING_AI_DEFAULT: ''};
  const passed = bash(step('Check required secrets'), all);
  expect(passed.status, passed.stdout + passed.stderr).toBe(0);
  for (const name of Object.keys(secrets).filter(name => name.startsWith('TOPEND_COPY'))) {
    const stopped = bash(step('Check required secrets'), {...all, [name]: ''});
    expect(stopped.status).toBe(1);
    expect(stopped.stdout).toContain(`${name} is empty`);
  }
  expect(bash(step('Create the folders and write the keys'), all).status).toBe(0);
  expect(list('keys')).toEqual(['copy-access-key', 'copy-bucket', 'copy-endpoint', 'copy-secret-key', 'data-key']);
  for (const [file, value] of [['data-key', KEY], ['copy-endpoint', 'endpoint'], ['copy-bucket', 'bucket'], ['copy-access-key', 'access'], ['copy-secret-key', 'secret']]) {
    expect(text(`keys/${file}`)).toBe(`${value}\n`);
    expect(fs.statSync(at('keys', file)).mode & 0o777).toBe(0o600);
  }
});

test('a deploy takes the first encrypted backup with its copy once, and is red when that fails', () => {
  executable('systemctl', 'echo "$*" >> "$ROOT/systemctl"; exit "${RESULT:-0}"');
  const first = step('First encrypted backup and its copy');
  expect(bash(first).status).toBe(0);
  expect(text('systemctl')).toBe('--user start topend-backup.service\n');
  expect(bash(first, {RESULT: '1'}).status).toBe(1);
  write(`backups/${archive(1)}`, 'encrypted');
  write('status/last-copy', 'now');
  fs.rmSync(at('systemctl'));
  expect(bash(first).status).toBe(0);
  expect(text('systemctl')).toBe('');
});

// In the images production runs, as the user the compose file names: their own shell and tools.
test.describe('in the real images', () => {
  test.skip(!dockerRuns, 'needs a running Docker');
  const inImage = (name, script) => spawnSync(docker, ['run', '--rm', '--network', 'none', '--user', /user: "(.+)"/.exec(service(name))[1],
    '-v', `${repo}/deployment:/deployment:ro`, '-e', `TOPEND_DB_PASSWORD=${PASSWORD}`, '--entrypoint', '/bin/sh', image(name), '-euc', script], {encoding: 'utf8'});

  test('the database image dumps, encrypts and erases', () => {
    const done = inImage('erase-backups', `
      mkdir -p /backups /erase /status /keys /backups-readable /mongo-readable /mongo-encrypted /fake
      echo ${KEY} > /keys/data-key; echo old > /backups/topend-20261201T033000Z.archive.gz; echo old > /backups-readable/old
      : > /erase/first.marker
      printf '#!/bin/sh\\necho ${WORD}\\n' > /fake/mongodump; chmod 755 /fake/mongodump
      PATH=/fake:$PATH sh /deployment/topend-erase.sh
      ls /backups /backups-readable /status
      gpg --batch --quiet --homedir /fake --pinentry-mode loopback --passphrase-file /keys/data-key --decrypt /backups/topend-*.gpg`);
    expect(done.status, done.stderr).toBe(0);
    expect(done.stdout).toMatch(/topend-\d{8}T\d{6}Z\.archive\.gz\.gpg/);
    expect(done.stdout).toContain('erase-answered');
    expect(done.stdout).toContain(WORD);
    expect(done.stdout).not.toMatch(/^(old|topend-20261201T033000Z\.archive\.gz)$/m);
  });

  test('the rclone image copies, and deletes a marker of another account in a folder of mode 1777', () => {
    const done = inImage('copy-backups', `
      mkdir -p /backups /erase /status /keys /bucket
      for name in endpoint bucket access-key secret-key; do echo invented > /keys/copy-$name; done
      echo new > /backups/${archive(2)}; echo old > /bucket/${archive(1)}
      : > /erase/first.marker; chown 65534:65534 /erase/first.marker; chown 1000:1000 /erase; chmod 1777 /erase
      echo first.marker > /status/erase-answered
      COPY_TARGET=/bucket sh /deployment/topend-copy.sh replace
      echo "erase: $(ls /erase)"; echo "bucket: $(ls /bucket)"; echo "status: $(ls /status)"`);
    expect(done.status, done.stderr).toBe(0);
    expect(done.stdout).toContain(`erase: \nbucket: ${archive(2)}\nstatus: last-copy\n`);
  });
});
