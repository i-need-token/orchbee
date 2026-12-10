import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
	mkdtempSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
	clientFailureCounts,
	clientFailureHelper,
	compareVersions,
	judgeClientExit,
	heldVersions,
	keepsActive,
	nextStart,
	parsePointer,
	storeRoot,
} from '../apps/orchbee/npm/orchbee/lib/launcher.mjs';
import { packageNpm } from './package-npm.mjs';

const stem = 'ob-test-0123456789abcdef';

function scratch(t) {
	const parent = realpathSync(tmpdir());
	const root = mkdtempSync(path.join(parent, 'orchbee-npm-test-'));
	t.after(() => {
		const actual = realpathSync(root);
		assert.equal(path.dirname(actual), parent);
		assert.ok(path.basename(actual).startsWith('orchbee-npm-test-'));
		rmSync(actual, { recursive: true });
	});
	return root;
}

/** A release directory whose manifest lists `files`; the signature is not checked here. */
function release(root, name, platform, version, files) {
	const directory = path.join(root, name);
	const entries = Object.entries(files).map(([file, content]) => {
		const target = path.join(directory, ...file.split('/'));
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, content);
		const sha256 = createHash('sha256').update(content).digest('hex');
		return { path: file, url: file, sha256, size: Buffer.byteLength(content) };
	});
	const manifest = { schemaVersion: 2, product: 'orchbee', platform, version, files: entries };
	writeFileSync(path.join(directory, 'release.json'), JSON.stringify(manifest) + '\n');
	writeFileSync(path.join(directory, 'release.json.sig'), '{}\n');
	return directory;
}

function windowsFiles(programStem = stem) {
	return Object.fromEntries(
		['', '-server', '-worker', '-terminal-host']
			.map((suffix) => [`${programStem}${suffix}.exe`, `program${suffix}`])
			.concat([
				['conpty/conpty.dll', 'conpty'],
				['cohort.json', '{}'],
			]),
	);
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

test('the main package depends on exactly the sub-packages of its run, at its own version', (t) => {
	const root = scratch(t);
	const directory = release(root, 'win', 'windows-x86_64', '0.1.0-beta.1', windowsFiles());
	const output = path.join(root, 'out');
	const [main, sub] = packageNpm({ version: '0.1.0-beta.1', output, releases: [directory] });

	const carrier = readJson(path.join(main, 'package.json'));
	assert.equal(carrier.name, stem);
	assert.equal(carrier.version, '0.1.0-beta.1');
	assert.deepEqual(carrier.optionalDependencies, { [`@${stem}/cli-win32-x64`]: '0.1.0-beta.1' });
	assert.deepEqual(Object.keys(carrier.bin), [stem]);
	assert.equal(carrier.scripts, undefined);
	assert.equal(carrier.publishConfig.tag, 'next');

	const platform = readJson(path.join(sub, 'package.json'));
	assert.equal(platform.name, `@${stem}/cli-win32-x64`);
	assert.equal(platform.version, '0.1.0-beta.1');
	assert.deepEqual([platform.os, platform.cpu], [['win32'], ['x64']]);
	assert.equal(platform.bin, undefined);
	assert.equal(platform.scripts, undefined);
	// The release directory travels unchanged, both documents included.
	for (const file of ['release.json', 'release.json.sig', `${stem}.exe`, 'conpty/conpty.dll'])
		assert.deepEqual(
			readFileSync(path.join(sub, 'release', ...file.split('/'))),
			readFileSync(path.join(directory, ...file.split('/'))),
			file,
		);
});

test('a release version is tagged latest and the release stem names the release packages', (t) => {
	const root = scratch(t);
	const directory = release(root, 'win', 'windows-x86_64', '0.1.0', windowsFiles('orchbee'));
	const [main] = packageNpm({
		version: '0.1.0',
		output: path.join(root, 'out'),
		releases: [directory],
	});
	const carrier = readJson(path.join(main, 'package.json'));
	assert.equal(carrier.name, 'orchbee');
	assert.deepEqual(carrier.optionalDependencies, { '@orchbee/cli-win32-x64': '0.1.0' });
	assert.equal(carrier.publishConfig.tag, 'latest');
});

test('every package names the building repository, which npm provenance requires', (t) => {
	const root = scratch(t);
	const directory = release(root, 'win', 'windows-x86_64', '0.1.0', windowsFiles('orchbee'));
	const url = 'https://github.com/owner/orchbee';
	const folders = packageNpm({
		version: '0.1.0',
		output: path.join(root, 'out'),
		releases: [directory],
		repositoryUrl: url,
	});
	for (const folder of folders)
		assert.deepEqual(readJson(path.join(folder, 'package.json')).repository, {
			type: 'git',
			url: `git+${url}.git`,
		});
	assert.throws(
		() =>
			packageNpm({
				version: '0.1.0',
				output: path.join(root, 'other'),
				releases: [directory],
				repositoryUrl: 'github.com/owner/orchbee',
			}),
		/repository URL/u,
	);
});

test('packaging refuses releases it cannot carry whole and unchanged', (t) => {
	const root = scratch(t);
	const good = release(root, 'win', 'windows-x86_64', '0.1.0', windowsFiles());
	const output = (name) => path.join(root, name);
	assert.throws(
		() => packageNpm({ version: '0.1.1', output: output('a'), releases: [good] }),
		/not 0\.1\.1/u,
	);
	assert.throws(
		() => packageNpm({ version: '0.1.0', output: output('b'), releases: [good, good] }),
		/Two release directories/u,
	);
	const tampered = release(root, 'tampered', 'windows-x86_64', '0.1.0', windowsFiles());
	writeFileSync(path.join(tampered, `${stem}-worker.exe`), 'changed');
	assert.throws(
		() => packageNpm({ version: '0.1.0', output: output('c'), releases: [tampered] }),
		/does not match/u,
	);
	const unsigned = release(root, 'unsigned', 'windows-x86_64', '0.1.0', windowsFiles());
	rmSync(path.join(unsigned, 'release.json.sig'));
	assert.throws(
		() => packageNpm({ version: '0.1.0', output: output('d'), releases: [unsigned] }),
		/release\.json\.sig is missing/u,
	);
	const dropped = release(root, 'dropped', 'windows-x86_64', '0.1.0', {
		...windowsFiles(),
		'agent-observation-adapters/node_modules/x.js': 'x',
	});
	assert.throws(
		() => packageNpm({ version: '0.1.0', output: output('e'), releases: [dropped] }),
		/npm would leave out/u,
	);
	mkdirSync(output('existing'));
	assert.throws(
		() => packageNpm({ version: '0.1.0', output: output('existing'), releases: [good] }),
		/existing/u,
	);
});

test('macOS and Linux sub-packages keep their programs executable, and only off Windows', (t) => {
	const root = scratch(t);
	const files = Object.fromEntries(
		['', '-server', '-worker', '-terminal-host'].map((suffix) => [`${stem}${suffix}`, 'program']),
	);
	const directory = release(root, 'linux', 'linux-x86_64', '0.1.0', files);
	if (process.platform === 'win32') {
		assert.throws(
			() => packageNpm({ version: '0.1.0', output: path.join(root, 'out'), releases: [directory] }),
			/executable bit/u,
		);
		return;
	}
	const [, sub] = packageNpm({
		version: '0.1.0',
		output: path.join(root, 'out'),
		releases: [directory],
	});
	assert.equal(readJson(path.join(sub, 'package.json')).name, `@${stem}/cli-linux-x64`);
	for (const suffix of ['', '-server', '-worker', '-terminal-host'])
		assert.equal(statSync(path.join(sub, 'release', stem + suffix)).mode & 0o111, 0o111);
});

test('the launcher orders versions by SemVer precedence', () => {
	const ascending = [
		'0.1.0-alpha',
		'0.1.0-alpha.1',
		'0.1.0-alpha.beta',
		'0.1.0-beta',
		'0.1.0-beta.2',
		'0.1.0-beta.11',
		'0.1.0-rc.1',
		'0.1.0',
		'0.1.1',
		'0.2.0',
		'0.10.0',
		'1.0.0',
	];
	for (let index = 1; index < ascending.length; index++) {
		assert.ok(compareVersions(ascending[index - 1], ascending[index]) < 0, ascending[index]);
		assert.ok(compareVersions(ascending[index], ascending[index - 1]) > 0, ascending[index]);
	}
	assert.equal(compareVersions('0.1.0-beta.1', '0.1.0-beta.1'), 0);
});

test('the launcher reads the shared pointer samples as the release records crate does', () => {
	const samples = readJson(
		path.join(import.meta.dirname, '..', 'crates/release-records/fixtures/pointers.json'),
	);
	for (const sample of samples.cases) {
		const text = sample.text ?? JSON.stringify(sample.pointer);
		assert.equal(parsePointer(text), sample.active, sample.name);
		assert.deepEqual(heldVersions(text), sample.held, sample.name);
	}
});

test('the launcher holds only the versions a fallback record holds above the active one', () => {
	const digest = 'a'.repeat(64);
	const entry = (product) => ({ product, manifest: digest });
	const pointer = (fallback) =>
		JSON.stringify({ version: 1, active: entry('0.2.0'), extensions: { fallback, other: 1 } });
	const fallback = {
		held: ['0.3.0', '0.2.0', '0.1.0'],
		move: {
			entry: entry('0.2.0'),
			back: false,
			restore: true,
			client: { since: 1, failures: 3 },
			session: { since: 1, starts: ['b'.repeat(32), 'c'.repeat(32)], failed: ['b'.repeat(32)] },
		},
	};
	assert.deepEqual(heldVersions(pointer(fallback)), ['0.3.0']);
});

test('the launcher keeps a store a person moved down until a version above the one they left', () => {
	const digest = 'a'.repeat(64);
	const entry = (product) => ({ product, manifest: digest });
	const pointer = (active, previous) =>
		JSON.stringify({ version: 1, active: entry(active), previous: entry(previous) });
	assert.equal(keepsActive(pointer('0.1.0', '0.3.0'), '0.2.0'), true);
	assert.equal(keepsActive(pointer('0.1.0', '0.3.0'), '0.3.0'), true);
	assert.equal(keepsActive(pointer('0.1.0', '0.3.0'), '0.3.1'), false);
	assert.equal(keepsActive(pointer('0.2.0', '0.1.0'), '0.3.0'), false);
});

test('the launcher records a failed Client through the previous version only while its move counts', () => {
	const digest = 'a'.repeat(64);
	const entry = (product) => ({ product, manifest: digest });
	const pointer = ({ active = '0.2.0', previous = '0.1.0', moved = entry(active), back = true }) =>
		JSON.stringify({
			version: 1,
			active: entry(active),
			...(previous === null ? {} : { previous: entry(previous) }),
			extensions: { fallback: { held: [], move: { entry: moved, back } } },
		});
	const started = `C:\\Store\\versions\\0.2.0\\${stem}.exe`;
	assert.deepEqual(clientFailureHelper(started, pointer({}), 'win32'), {
		program: `C:\\Store\\versions\\0.1.0\\${stem}.exe`,
		argument: '--record-client-failure',
		version: '0.2.0',
	});
	// A previous version up to 0.1.0-beta.24 reads only the helper's earlier spelling.
	assert.deepEqual(
		clientFailureHelper(
			`C:\\Store\\versions\\0.1.0-beta.26\\${stem}.exe`,
			pointer({ active: '0.1.0-beta.26', previous: '0.1.0-beta.24' }),
			'win32',
		),
		{
			program: `C:\\Store\\versions\\0.1.0-beta.24\\${stem}.exe`,
			argument: '--record-client-failure-v1',
			version: '0.1.0-beta.26',
		},
	);
	assert.deepEqual(
		clientFailureHelper(
			`/Users/a/.local/share/${stem}/versions/0.2.0/${stem}`,
			pointer({}),
			'darwin',
		),
		{
			program: `/Users/a/.local/share/${stem}/versions/0.1.0/${stem}`,
			argument: '--record-client-failure',
			version: '0.2.0',
		},
	);
	for (const [name, text] of [
		['may not fall back', pointer({ back: false })],
		['no previous', pointer({ previous: null })],
		['a move for another entry', pointer({ moved: entry('0.1.0') })],
		[
			'a move for another manifest',
			pointer({ moved: { product: '0.2.0', manifest: 'b'.repeat(64) } }),
		],
		['another version active', pointer({ active: '0.3.0', previous: '0.2.0' })],
		['no pointer', null],
		['invalid', '{}'],
	])
		assert.equal(clientFailureHelper(started, text, 'win32'), null, name);
});

test('the launcher counts a failed Client only inside the Client window of its move, as the store does', () => {
	const digest = 'a'.repeat(64);
	const entry = (product) => ({ product, manifest: digest });
	const pointer = ({ active = '0.2.0', back = true, client } = {}) =>
		JSON.stringify({
			version: 1,
			active: entry(active),
			previous: entry('0.1.0'),
			extensions: {
				fallback: { held: [], move: { entry: entry(active), back, ...(client && { client }) } },
			},
		});
	const started = `C:\\Store\\versions\\0.2.0\\${stem}.exe`;
	// The store's window: ten minutes from the first failure or start it records, three failures.
	const since = 1_794_000_000_000;
	const window = 600_000;
	for (const [name, text, now, counts] of [
		['window not yet opened', pointer(), since, true],
		['window open', pointer({ client: { since, failures: 2 } }), since + window - 1, true],
		['window closed', pointer({ client: { since, failures: 0 } }), since + window, false],
		['before the window', pointer({ client: { since, failures: 0 } }), since - 1, false],
		['window full', pointer({ client: { since, failures: 3 } }), since + 1, false],
		['may not fall back', pointer({ back: false }), since, false],
		['another version active', pointer({ active: '0.3.0' }), since, false],
		['no pointer', null, since, false],
	])
		assert.equal(clientFailureCounts(started, text, now, 'win32'), counts, name);
});

test('the launcher reads the store root the install command writes', () => {
	const windows = { LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' };
	assert.equal(
		storeRoot('orchbee', 'win32', windows),
		'C:\\Users\\a\\AppData\\Local\\Programs\\Orchbee',
	);
	assert.equal(
		storeRoot(stem, 'win32', windows),
		`C:\\Users\\a\\AppData\\Local\\Programs\\${stem}`,
	);
	assert.equal(
		storeRoot(stem, 'win32', { ...windows, ORCHBEE_INSTALL_DIR: 'D:\\store' }),
		'D:\\store',
	);
	assert.equal(storeRoot(stem, 'win32', { ...windows, ORCHBEE_INSTALL_DIR: 'relative' }), null);
	assert.equal(storeRoot('orchbee', 'linux', { HOME: '/home/a' }), '/home/a/.local/share/orchbee');
});

test('the launcher tells a failed start or join from a normal exit by status', () => {
	// Node reports a Windows status unsigned; a negative reading is the same status.
	for (const code of [null, 76, 101, 0xc0000005, 0xc0000135, 0xc0000409, 0xc00000fd, -1073741819])
		assert.equal(judgeClientExit(code), 'failed', String(code));
	assert.equal(judgeClientExit(75), 'relaunch');
	for (const code of [0, 1, 6, 8, 130, 0xc000013a, 0x80000003])
		assert.equal(judgeClientExit(code), 'normal', String(code));
});

const end = (status) => ({ step: 'end', status });

test('the launcher moves on after each start by its verdict', () => {
	// The third column: whether the store counts the Client's failure.
	for (const [start, code, counted, step] of [
		['first', 0, false, end(0)],
		['first', 3, false, end(3)],
		['first', 75, false, { step: 'relaunch' }],
		['first', null, true, { step: 'unavailable' }],
		['first', 76, true, end(1)],
		['first', 101, true, end(101)],
		['relaunch', null, true, { step: 'return' }],
		['relaunch', 76, true, { step: 'return' }],
		['relaunch', 0xc0000005, true, { step: 'return' }],
		['relaunch', 1, false, end(1)],
		['relaunch', 75, false, { step: 'relaunch' }],
		// A failure the store no longer counts ends as after a first start.
		['relaunch', null, false, { step: 'unavailable' }],
		['relaunch', 76, false, end(1)],
		['relaunch', 0xc0000005, false, end(0xc0000005)],
		['return', null, true, { step: 'unavailable' }],
		['return', 76, true, end(1)],
		['return', 75, false, { step: 'relaunch' }],
	])
		assert.deepEqual(nextStart(start, code, counted, [], 0), step, `${start} ${code} ${counted}`);
});

test('the launcher relaunches at most three times in ten seconds', () => {
	const now = 60_000;
	for (const [history, step] of [
		[[now - 9_900, now - 5_000], { step: 'relaunch' }],
		[[now - 9_900, now - 5_000, now - 100], { step: 'end', status: 1 }],
		[[now - 10_000, now - 5_000, now - 100], { step: 'relaunch' }],
		[[now - 30_000, now - 20_000, now - 12_000], { step: 'relaunch' }],
	])
		for (const start of ['first', 'relaunch', 'return'])
			assert.deepEqual(nextStart(start, 75, false, history, now), step, `${start} ${history}`);
});
