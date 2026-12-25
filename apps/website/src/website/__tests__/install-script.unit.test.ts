import { spawn, spawnSync } from 'node:child_process';
import {
	createHash,
	createPrivateKey,
	createPublicKey,
	generateKeyPairSync,
	sign,
} from 'node:crypto';
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

const INSTALL_SCRIPT = fileURLToPath(new URL('../../../public/install.sh', import.meta.url));
const INSTALL_PS1 = fileURLToPath(new URL('../../../public/install.ps1', import.meta.url));
const SIGNATURE_SOURCE = fileURLToPath(
	new URL('../../../../orchbee/src/cli/update/signature.rs', import.meta.url),
);
const FIXTURES_DIRECTORY = fileURLToPath(
	new URL('../../../../orchbee/src/cli/update/tests/fixtures/', import.meta.url),
);
const TRACKED_MACOS_FEED = fileURLToPath(
	new URL('../../../public/update/stable/macos-aarch64/feed.json.signed', import.meta.url),
);
const TRACKED_MACOS_SIG = fileURLToPath(
	new URL('../../../public/update/stable/macos-aarch64/feed.json.sig', import.meta.url),
);
const TRACKED_WINDOWS_FEED = fileURLToPath(
	new URL('../../../public/update/stable/windows-x86_64/feed.json.signed', import.meta.url),
);
const TRACKED_WINDOWS_SIG = fileURLToPath(
	new URL('../../../public/update/stable/windows-x86_64/feed.json.sig', import.meta.url),
);

function rustKeyTable(source: string, name: 'RELEASE_KEYS' | 'TEST_KEYS'): string[] {
	const table = new RegExp(`const ${name}: &\\[TrustedKey\\] = &\\[([\\s\\S]*?)\\];`, 'u').exec(
		source,
	);
	const body = (table?.[1] ?? '').replace(/\/\/[^\n]*/gu, '');
	return [...body.matchAll(/TrustedKey::from_hex\(\s*"([0-9a-f]{64})"\s*,?\s*\)/gu)].flatMap(
		(match) => (match[1] === undefined ? [] : [match[1]]),
	);
}

function shellKeyTable(script: string, variable: 'ob_release_keys' | 'ob_test_keys'): string[] {
	const match = new RegExp(`^${variable}='([\\s\\S]*?)'$`, 'mu').exec(script);
	const body = match?.[1] ?? '';
	return body
		.split(/\s+/u)
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

interface PosixShellToolchain {
	readonly sh: string;
	readonly pathEnv: string;
	readonly hasEd25519Openssl: boolean;
}

/**
 * Finds a native POSIX `sh` without ever invoking WSL, and notes whether an Ed25519-capable
 * `openssl` is available alongside it. On Windows, uses Git for Windows's `usr\bin\sh.exe`.
 */
function findPosixShellToolchain(): PosixShellToolchain | undefined {
	const nodeDir = path.dirname(process.execPath);
	if (process.platform === 'win32') {
		const currentPath = process.env['Path'] ?? process.env['PATH'] ?? '';
		const pathEntries = currentPath.split(';');
		const candidates = new Set<string>();
		for (const entry of pathEntries) {
			const trimmed = entry.trim().replace(/^"(.*)"$/u, '$1');
			if (trimmed === '' || /system32|windowsapps|wsl/iu.test(trimmed)) continue;
			const gitCandidate = path.join(trimmed, 'git.exe');
			if (existsSync(gitCandidate)) {
				const gitRoot = path.dirname(path.dirname(gitCandidate));
				candidates.add(path.join(gitRoot, 'usr', 'bin'));
			}
		}
		const programFiles = process.env['ProgramFiles'];
		if (programFiles !== undefined) {
			candidates.add(path.join(programFiles, 'Git', 'usr', 'bin'));
		}
		for (const usrBin of candidates) {
			const sh = path.join(usrBin, 'sh.exe');
			const openssl = path.join(usrBin, 'openssl.exe');
			if (!existsSync(sh)) continue;
			let hasEd25519Openssl = false;
			if (existsSync(openssl)) {
				const help = spawnSync(openssl, ['pkeyutl', '-help'], {
					encoding: 'utf8',
					windowsHide: true,
				});
				hasEd25519Openssl = `${help.stdout ?? ''}${help.stderr ?? ''}`.includes('-rawin');
			}
			return { sh, pathEnv: `${usrBin};${nodeDir};${currentPath}`, hasEd25519Openssl };
		}
		return undefined;
	}

	const sh = '/bin/sh';
	if (!existsSync(sh)) return undefined;
	const probe = spawnSync(
		sh,
		[
			'-c',
			'for c in "$(command -v openssl 2>/dev/null)" /opt/homebrew/opt/openssl@3/bin/openssl /usr/local/opt/openssl@3/bin/openssl /opt/local/bin/openssl; do [ -n "$c" ] && [ -x "$c" ] && "$c" pkeyutl -help 2>&1 | grep -q -- -rawin && exit 0; done; exit 1',
		],
		{ encoding: 'utf8' },
	);
	const currentPath = process.env['PATH'] ?? '/usr/bin:/bin';
	return {
		sh,
		pathEnv: `${nodeDir}:${currentPath}`,
		hasEd25519Openssl: probe.status === 0,
	};
}

function toPosixPath(filename: string): string {
	const normalized = filename.replaceAll('\\', '/');
	const drive = /^([A-Za-z]):\/(.*)$/u.exec(normalized);
	if (drive?.[1] !== undefined && drive[2] !== undefined) {
		return `/${drive[1].toLowerCase()}/${drive[2]}`;
	}
	return normalized;
}

function prependPath(binDir: string, pathEnv: string): string {
	return process.platform === 'win32' ? `${binDir};${pathEnv}` : `${binDir}:${pathEnv}`;
}

function writeExecutableScript(filePath: string, body: string): void {
	writeFileSync(filePath, body, { encoding: 'utf8' });
	chmodSync(filePath, 0o755);
}

function signBytes(bytes: Buffer, domainPrefix: string) {
	const { publicKey, privateKey } = generateKeyPairSync('ed25519');
	const spki = publicKey.export({ format: 'der', type: 'spki' });
	const rawPublic = spki.subarray(spki.length - 32);
	const keyId = createHash('sha256').update(rawPublic).digest('hex').slice(0, 16);
	const signed = Buffer.concat([Buffer.from(`${domainPrefix}\n`, 'utf8'), bytes]);
	const signature = sign(null, signed, privateKey).toString('base64');
	return { keyId, algorithm: 'ed25519' as const, signature };
}

/**
 * How long one install.sh run may take before it is stopped. A run starts dozens of processes,
 * about one for each step of the script. On Windows each is a Git for Windows process, whose start
 * can take a tenth of a second even on an idle machine, so one run there can take ten seconds.
 */
const RUN_DEADLINE_MS = 30_000;

function runVerifyFeed(
	toolchain: PosixShellToolchain,
	{
		feed,
		signature,
		testFeedEnv = 'file:///test/feed.json',
		locale = 'en_US.UTF-8',
		verifier = 'openssl',
	}: {
		readonly feed: Buffer;
		readonly signature: Buffer;
		readonly testFeedEnv?: string;
		readonly locale?: string;
		readonly verifier?: 'openssl' | 'node';
	},
) {
	const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-sh-test-'));
	try {
		writeFileSync(path.join(scratch, 'feed.json'), feed);
		writeFileSync(path.join(scratch, 'feed.json.sig'), signature);
		let pathEnv = toolchain.pathEnv;
		if (verifier === 'node') {
			const stubBin = path.join(scratch, 'stub-bin');
			mkdirSync(stubBin, { recursive: true });
			// Simulates macOS LibreSSL `/usr/bin/openssl` whose `pkeyutl -help` lacks `-rawin`.
			writeExecutableScript(
				path.join(stubBin, 'openssl'),
				'#!/bin/sh\nif [ "${1:-}" = "pkeyutl" ]; then printf "Usage: pkeyutl [options]\\n"; exit 0; fi\nexit 1\n',
			);
			pathEnv = prependPath(stubBin, pathEnv);
		}
		const scriptSource = readFileSync(INSTALL_SCRIPT, 'utf8').replace(/\nob_main "\$@"\s*$/u, '\n');
		const harness = `${scriptSource}
ob_choose_locale
${verifier === 'node' ? "ob_openssl_paths=''" : ''}
ob_tmp=${JSON.stringify(toPosixPath(scratch))}
ob_feed_url='https://orchbee.com/update/stable/macos-aarch64/feed.json'
ob_verify_feed
`;
		const baseEnv: NodeJS.ProcessEnv = {
			...process.env,
			LC_ALL: locale,
			ORCHBEE_INSTALL_SH_FEED: testFeedEnv,
			PATH: pathEnv,
			...(process.platform === 'win32' ? { Path: pathEnv } : {}),
		};
		const result = spawnSync(toolchain.sh, ['-s'], {
			input: harness,
			encoding: 'utf8',
			env: baseEnv,
			timeout: RUN_DEADLINE_MS,
			windowsHide: true,
		});
		if (result.error !== undefined) throw result.error;
		return {
			status: result.status,
			stdout: result.stdout ?? '',
			stderr: result.stderr ?? '',
		};
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

const posixToolchain = findPosixShellToolchain();
// Only a bare developer Mac without Homebrew openssl@3 lacks Ed25519 pkeyutl -rawin; CI runners and
// Windows Git for Windows carry it, while the Node fallback tests run everywhere POSIX sh exists.
const skipOpensslVerification =
	(posixToolchain === undefined || !posixToolchain.hasEd25519Openssl) &&
	process.platform === 'darwin';

function requirePosixShellToolchain(): PosixShellToolchain {
	if (posixToolchain === undefined) {
		throw new Error('Expected POSIX sh on this host.');
	}
	return posixToolchain;
}

function requireOpensslToolchain(): PosixShellToolchain {
	const toolchain = requirePosixShellToolchain();
	if (!toolchain.hasEd25519Openssl) {
		throw new Error('Expected Ed25519-capable openssl on this host.');
	}
	return toolchain;
}

// Vitest judges a synchronous case only after it returns, so only a run's deadline stops a run,
// and a case may take as long as the deadlines of its runs. A case here makes at most eight runs.
describe('install.sh feed signature verification', { timeout: 8 * RUN_DEADLINE_MS }, () => {
	it('embeds the exact RELEASE_KEYS and TEST_KEYS from signature.rs', () => {
		const rustSource = readFileSync(SIGNATURE_SOURCE, 'utf8');
		const installScript = readFileSync(INSTALL_SCRIPT, 'utf8');
		const expectedRelease = rustKeyTable(rustSource, 'RELEASE_KEYS');
		const expectedTest = rustKeyTable(rustSource, 'TEST_KEYS');
		expect(expectedRelease.length).toBeGreaterThan(0);
		expect(expectedTest.length).toBeGreaterThan(0);
		expect(shellKeyTable(installScript, 'ob_release_keys')).toEqual(expectedRelease);
		expect(shellKeyTable(installScript, 'ob_test_keys')).toEqual(expectedTest);
	});

	it.skipIf(skipOpensslVerification)(
		'admits valid release, test-mode and multi-key rotated signatures',
		() => {
			const toolchain = requireOpensslToolchain();
			const fixtureFeed = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.signed'));
			const fixtureSig = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.sig'));

			const validTest = runVerifyFeed(toolchain, { feed: fixtureFeed, signature: fixtureSig });
			expect({ status: validTest.status, stderr: validTest.stderr }).toEqual({
				status: 0,
				stderr: '',
			});

			const prodFeed = readFileSync(TRACKED_MACOS_FEED);
			const prodSig = readFileSync(TRACKED_MACOS_SIG);
			const validProd = runVerifyFeed(toolchain, {
				feed: prodFeed,
				signature: prodSig,
				testFeedEnv: '',
			});
			expect({ status: validProd.status, stderr: validProd.stderr }).toEqual({
				status: 0,
				stderr: '',
			});

			const unknownEntry = signBytes(fixtureFeed, 'orchbee-update-feed-v1');
			const parsedFixture = JSON.parse(fixtureSig.toString('utf8')) as {
				signatures: { keyId: string; algorithm: string; signature: string }[];
			};
			const trustedEntry = parsedFixture.signatures[0];
			expect(trustedEntry).toBeDefined();
			const rotatedSig = Buffer.from(
				JSON.stringify({
					signatures: [
						unknownEntry,
						{
							signature: trustedEntry?.signature,
							algorithm: 'ed25519',
							keyId: trustedEntry?.keyId,
						},
					],
				}) + '\n',
				'utf8',
			);
			const validRotated = runVerifyFeed(toolchain, { feed: fixtureFeed, signature: rotatedSig });
			expect({ status: validRotated.status, stderr: validRotated.stderr }).toEqual({
				status: 0,
				stderr: '',
			});
		},
	);

	it.skipIf(skipOpensslVerification)(
		'fails closed on tampered feeds, untrusted keys, test keys in production, wrong domain or malformed documents',
		() => {
			const toolchain = requireOpensslToolchain();
			const fixtureFeed = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.signed'));
			const fixtureSig = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.sig'));
			const parsedFixture = JSON.parse(fixtureSig.toString('utf8')) as {
				signatures: { keyId: string; algorithm: string; signature: string }[];
			};
			const trustedEntry = parsedFixture.signatures[0];
			expect(trustedEntry).toBeDefined();

			const testKeyInProd = runVerifyFeed(toolchain, {
				feed: fixtureFeed,
				signature: fixtureSig,
				testFeedEnv: '',
			});
			expect(testKeyInProd.status).toBe(1);
			expect(testKeyInProd.stderr).toContain('Nothing was installed.');

			const tamperedFeed = Buffer.from(
				fixtureFeed.toString('utf8').replace('"fixture.1"', '"fixture.2"'),
				'utf8',
			);
			const tamperedEn = runVerifyFeed(toolchain, { feed: tamperedFeed, signature: fixtureSig });
			expect(tamperedEn.status).toBe(1);
			expect(tamperedEn.stderr).toContain('Nothing was installed.');

			const tamperedZh = runVerifyFeed(toolchain, {
				feed: tamperedFeed,
				signature: fixtureSig,
				locale: 'zh_CN.UTF-8',
			});
			expect(tamperedZh.status).toBe(1);
			expect(tamperedZh.stderr).toContain('未安装任何内容。');

			const untrustedSig = Buffer.from(
				JSON.stringify({ signatures: [signBytes(fixtureFeed, 'orchbee-update-feed-v1')] }) + '\n',
				'utf8',
			);
			const untrusted = runVerifyFeed(toolchain, { feed: fixtureFeed, signature: untrustedSig });
			expect(untrusted.status).toBe(1);
			expect(untrusted.stderr).toContain('Nothing was installed.');

			const wrongDomainSig = Buffer.from(
				JSON.stringify({
					signatures: [
						{
							keyId: trustedEntry?.keyId,
							algorithm: 'ed25519',
							signature: signBytes(fixtureFeed, 'orchbee-release-manifest-v2').signature,
						},
					],
				}) + '\n',
				'utf8',
			);
			const wrongDomain = runVerifyFeed(toolchain, {
				feed: fixtureFeed,
				signature: wrongDomainSig,
			});
			expect(wrongDomain.status).toBe(1);

			for (const badSig of [
				Buffer.from('{"signatures":[]}\n'),
				Buffer.from(`{"signatures":[${JSON.stringify(trustedEntry)}],"extra":1}\n`),
				Buffer.from(' '.repeat(4097)),
			]) {
				const malformed = runVerifyFeed(toolchain, { feed: fixtureFeed, signature: badSig });
				expect(malformed.status).toBe(1);
				expect(malformed.stderr).toContain('Nothing was installed.');
			}
		},
	);

	it('falls back to Node.js Ed25519 verification when OpenSSL lacks pkeyutl -rawin', () => {
		const toolchain = requirePosixShellToolchain();
		const fixtureFeed = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.signed'));
		const fixtureSig = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.sig'));
		const prodFeed = readFileSync(TRACKED_MACOS_FEED);
		const prodSig = readFileSync(TRACKED_MACOS_SIG);

		const validProd = runVerifyFeed(toolchain, {
			feed: prodFeed,
			signature: prodSig,
			testFeedEnv: '',
			verifier: 'node',
		});
		expect({ status: validProd.status, stderr: validProd.stderr }).toEqual({
			status: 0,
			stderr: '',
		});

		const validTest = runVerifyFeed(toolchain, {
			feed: fixtureFeed,
			signature: fixtureSig,
			verifier: 'node',
		});
		expect({ status: validTest.status, stderr: validTest.stderr }).toEqual({
			status: 0,
			stderr: '',
		});

		const tamperedFeed = Buffer.from(
			fixtureFeed.toString('utf8').replace('"fixture.1"', '"fixture.2"'),
			'utf8',
		);
		const tampered = runVerifyFeed(toolchain, {
			feed: tamperedFeed,
			signature: fixtureSig,
			verifier: 'node',
		});
		expect(tampered.status).toBe(1);
		expect(tampered.stderr).toContain('Nothing was installed.');

		const untrustedSig = Buffer.from(
			JSON.stringify({ signatures: [signBytes(fixtureFeed, 'orchbee-update-feed-v1')] }) + '\n',
			'utf8',
		);
		const untrusted = runVerifyFeed(toolchain, {
			feed: fixtureFeed,
			signature: untrustedSig,
			verifier: 'node',
		});
		expect(untrusted.status).toBe(1);
		expect(untrusted.stderr).toContain('Nothing was installed.');

		const testKeyInProd = runVerifyFeed(toolchain, {
			feed: fixtureFeed,
			signature: fixtureSig,
			testFeedEnv: '',
			verifier: 'node',
		});
		expect(testKeyInProd.status).toBe(1);
		expect(testKeyInProd.stderr).toContain('Nothing was installed.');
	});
});

function createFakeAppBundle(rootDir: string, version: string, helperSupported = true): void {
	const cohortDir = path.join(rootDir, 'Orchbee.app', 'Contents', 'Resources', 'cohort');
	mkdirSync(cohortDir, { recursive: true });
	writeFileSync(
		path.join(cohortDir, 'release.json'),
		JSON.stringify({ version, buildId: `${version}.build` }) + '\n',
		'utf8',
	);
	writeFileSync(
		path.join(rootDir, 'Orchbee.app', 'Contents', 'Info.plist'),
		`<plist><string>${version}</string></plist>\n`,
		'utf8',
	);
	writeExecutableScript(
		path.join(cohortDir, 'orchbee'),
		helperSupported
			? '#!/bin/sh\nprintf \'{"schema": "orchbee.install", "version": 1, "result": {"activated": true}}\\n\'\nexit 0\n'
			: '#!/bin/sh\nexit 2\n',
	);
}

function runInstallDesktop(
	toolchain: PosixShellToolchain,
	{
		existingVersion,
		newVersion = '0.2.0',
		running,
		sessionRunning = false,
		quitBehavior = 'exits',
		goesOver = false,
		helperSupported = true,
		locale = 'en_US.UTF-8',
	}: {
		readonly existingVersion: string | null;
		readonly newVersion?: string;
		readonly running: boolean;
		/** Whether the open window switches to the store's version by itself, as its launcher does. */
		readonly goesOver?: boolean;
		readonly sessionRunning?: boolean;
		readonly quitBehavior?: 'exits' | 'stays-running' | 'hangs';
		readonly helperSupported?: boolean;
		readonly locale?: string;
	},
) {
	const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-desktop-test-'));
	try {
		const stubBin = path.join(scratch, 'stub-bin');
		const appsDir = path.join(scratch, 'Applications');
		const workTmp = path.join(scratch, 'tmp');
		const archiveBuild = path.join(scratch, 'archive-src');
		const windowFolder = `orchbee-desktop-${newVersion}-macos-aarch64`;
		const windowName = `${windowFolder}.zip`;
		mkdirSync(stubBin, { recursive: true });
		mkdirSync(appsDir, { recursive: true });
		mkdirSync(workTmp, { recursive: true });
		mkdirSync(path.join(archiveBuild, windowFolder), { recursive: true });

		createFakeAppBundle(path.join(archiveBuild, windowFolder), newVersion, helperSupported);
		if (existingVersion !== null) {
			createFakeAppBundle(appsDir, existingVersion, true);
		}
		const runningMarkerPosix = toPosixPath(path.join(scratch, 'bundle-running'));
		const osascriptLogPosix = toPosixPath(path.join(scratch, 'osascript.log'));
		const openLogPosix = toPosixPath(path.join(scratch, 'open.log'));
		const expectedTargetPosix = `${toPosixPath(appsDir)}/Orchbee.app`;
		const runningProcesses = [
			...(running ? [`${expectedTargetPosix}/Contents/MacOS/Orchbee`] : []),
			...(sessionRunning ? [`${expectedTargetPosix}/Contents/Resources/cohort/orchbee`] : []),
		];
		if (runningProcesses.length > 0) {
			writeFileSync(path.join(scratch, 'bundle-running'), `${runningProcesses.join('\n')}\n`);
		}
		if (goesOver) {
			const newBundle = `${toPosixPath(path.join(archiveBuild, windowFolder))}/Orchbee.app`;
			writeExecutableScript(
				path.join(
					archiveBuild,
					windowFolder,
					'Orchbee.app',
					'Contents',
					'Resources',
					'cohort',
					'orchbee',
				),
				`#!/bin/sh
printf '{"schema": "orchbee.install", "version": 1, "result": {"activated": true}}\\n'
rm -f ${JSON.stringify(runningMarkerPosix)}
(
	sleep 1
	rm -rf ${JSON.stringify(expectedTargetPosix)}
	cp -R ${JSON.stringify(newBundle)} ${JSON.stringify(expectedTargetPosix)}
	printf '%s\\n' ${JSON.stringify(`${expectedTargetPosix}/Contents/MacOS/Orchbee`)} >${JSON.stringify(runningMarkerPosix)}
) </dev/null >/dev/null 2>&1 &
`,
			);
		}

		writeExecutableScript(
			path.join(stubBin, 'ditto'),
			'#!/bin/sh\nrm -rf "$2" && cp -R "$1" "$2"\n',
		);
		writeExecutableScript(
			path.join(stubBin, 'codesign'),
			'#!/bin/sh\n[ -d "$4" ] && [ -f "$4/Contents/Resources/cohort/release.json" ]\n',
		);
		writeExecutableScript(
			path.join(stubBin, 'pgrep'),
			`#!/bin/sh
[ -f ${JSON.stringify(runningMarkerPosix)} ] || exit 1
pattern=''
while [ $# -gt 0 ]; do
	case $1 in
	-u) shift ;;
	-f) shift; pattern=$1 ;;
	*) pattern=$1 ;;
	esac
	shift
done
grep -E -- "$pattern" ${JSON.stringify(runningMarkerPosix)} >/dev/null 2>&1
`,
		);
		// A quit request that never returns lasts as long as a run's deadline and starts after its
		// run does, so a script that waited on it would be stopped at the deadline.
		writeExecutableScript(
			path.join(stubBin, 'osascript'),
			`#!/bin/sh
target=''
for arg in "$@"; do
	target=$arg
done
printf '%s\\n' "$target" >>${JSON.stringify(osascriptLogPosix)}
${quitBehavior === 'exits' ? `rm -f ${JSON.stringify(runningMarkerPosix)}` : ':'}
${quitBehavior === 'hangs' ? `exec sleep ${RUN_DEADLINE_MS / 1000}` : 'exit 0'}
`,
		);
		writeExecutableScript(
			path.join(stubBin, 'open'),
			`#!/bin/sh\nprintf '%s\\n' "$1" >>${JSON.stringify(openLogPosix)}\nexit 0\n`,
		);

		const scriptSource = readFileSync(INSTALL_SCRIPT, 'utf8').replace(/\nob_main "\$@"\s*$/u, '\n');
		const harness = `${scriptSource}
ob_choose_locale
ob_tmp=${JSON.stringify(toPosixPath(workTmp))}
ob_stem='orchbee'
ob_window_version=${JSON.stringify(newVersion)}
ob_window_folder=${JSON.stringify(windowFolder)}
ob_window_name=${JSON.stringify(windowName)}
ob_quit_polls=2
ob_quit_poll_sleep=0.01
ob_quit_check_sleep=0.01
ob_stay_polls=2
ob_follow_poll_sleep=0.05
${quitBehavior === 'hangs' ? 'ob_quit_timeout=1' : ''}
tar -c -f "$ob_tmp/$ob_window_name" -C ${JSON.stringify(toPosixPath(archiveBuild))} "$ob_window_folder"
ob_install_desktop
`;
		const pathEnv = prependPath(stubBin, toolchain.pathEnv);
		const env: NodeJS.ProcessEnv = {
			...process.env,
			LC_ALL: locale,
			ORCHBEE_INSTALL_SH_APPLICATIONS: toPosixPath(appsDir),
			PATH: pathEnv,
			...(process.platform === 'win32' ? { Path: pathEnv } : {}),
		};
		const result = spawnSync(toolchain.sh, ['-s'], {
			input: harness,
			encoding: 'utf8',
			env,
			timeout: RUN_DEADLINE_MS,
			windowsHide: true,
		});
		if (result.error !== undefined) throw result.error;
		const installedRelease = JSON.parse(
			readFileSync(
				path.join(appsDir, 'Orchbee.app', 'Contents', 'Resources', 'cohort', 'release.json'),
				'utf8',
			),
		) as { version: string };
		const readLog = (name: string) =>
			existsSync(path.join(scratch, name))
				? readFileSync(path.join(scratch, name), 'utf8').trim().split('\n').filter(Boolean)
				: [];
		return {
			status: result.status,
			stdout: result.stdout ?? '',
			stderr: result.stderr ?? '',
			installedVersion: installedRelease.version,
			appsEntries: readdirSync(appsDir).sort(),
			osascriptTargets: readLog('osascript.log'),
			openTargets: readLog('open.log'),
			expectedTargetPosix,
		};
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

// As with the signature cases, a case may take as long as the deadlines of its runs. A case here
// makes at most two runs.
describe('install.sh --desktop live hot-swap', { timeout: 2 * RUN_DEADLINE_MS }, () => {
	it('leaves a running bundle untouched when it already runs the exact release', () => {
		const toolchain = requirePosixShellToolchain();
		const en = runInstallDesktop(toolchain, {
			existingVersion: '0.2.0',
			newVersion: '0.2.0',
			running: true,
		});
		expect(en.status).toBe(0);
		expect(en.stderr).toBe('');
		expect(en.osascriptTargets).toEqual([]);
		expect(en.openTargets).toEqual([]);
		expect(en.installedVersion).toBe('0.2.0');
	});

	it('leaves the application to an open window that goes over to the new version by itself', () => {
		const toolchain = requirePosixShellToolchain();
		const followed = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: true,
			goesOver: true,
		});
		expect(followed.status).toBe(0);
		expect(followed.stderr).toBe('');
		expect(followed.stdout).toContain('Updated Orchbee.app to 0.2.0 and reopened it');
		expect(followed.osascriptTargets).toEqual([]);
		expect(followed.openTargets).toEqual([]);
		expect(followed.installedVersion).toBe('0.2.0');
		expect(followed.appsEntries).toEqual(['Orchbee.app']);
	});

	it('stages first, quits an older running bundle that stays open, swaps it and reopens it', () => {
		const toolchain = requirePosixShellToolchain();
		const updated = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: true,
			quitBehavior: 'exits',
		});
		expect(updated.status).toBe(0);
		expect(updated.stderr).toBe('');
		expect(updated.osascriptTargets).toEqual([updated.expectedTargetPosix]);
		expect(updated.openTargets).toEqual([updated.expectedTargetPosix]);
		expect(updated.installedVersion).toBe('0.2.0');
		expect(updated.appsEntries).toEqual(['Orchbee.app']);
	});

	it('leaves the bundle in place and asks no closed window to quit when only a Session runs from it', () => {
		const toolchain = requirePosixShellToolchain();
		const staged = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: false,
			sessionRunning: true,
			helperSupported: true,
		});
		expect(staged.status).toBe(0);
		expect(staged.stderr).toBe('');
		expect(staged.osascriptTargets).toEqual([]);
		expect(staged.openTargets).toEqual([]);
		expect(staged.installedVersion).toBe('0.1.0');
		expect(staged.appsEntries).toEqual(['Orchbee.app']);

		const withoutStore = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: false,
			sessionRunning: true,
			helperSupported: false,
		});
		expect(withoutStore.status).toBe(1);
		expect(withoutStore.osascriptTargets).toEqual([]);
		expect(withoutStore.installedVersion).toBe('0.1.0');
		expect(withoutStore.appsEntries).toEqual(['Orchbee.app']);
	});

	it('keeps the bundle and fails when the open window refuses to quit and the store lacks the version', () => {
		const toolchain = requirePosixShellToolchain();
		const refused = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: true,
			quitBehavior: 'stays-running',
			helperSupported: false,
		});
		expect(refused.status).toBe(1);
		expect(refused.osascriptTargets).toEqual([refused.expectedTargetPosix]);
		expect(refused.openTargets).toEqual([]);
		expect(refused.installedVersion).toBe('0.1.0');
		expect(refused.appsEntries).toEqual(['Orchbee.app']);
	});

	it('does not wait on a quit request that never returns and ends like the refusing window', () => {
		const toolchain = requirePosixShellToolchain();
		const hung = runInstallDesktop(toolchain, {
			existingVersion: '0.1.0',
			newVersion: '0.2.0',
			running: true,
			quitBehavior: 'hangs',
			helperSupported: true,
		});
		expect(hung.status).toBe(0);
		expect(hung.stderr).toBe('');
		expect(hung.osascriptTargets).toEqual([hung.expectedTargetPosix]);
		expect(hung.openTargets).toEqual([]);
		expect(hung.installedVersion).toBe('0.1.0');
		expect(hung.appsEntries).toEqual(['Orchbee.app']);
	});
});

interface ProcessResult {
	readonly status: number | null;
	readonly stdout: string;
	readonly stderr: string;
}

/**
 * Runs `program` with its standard input at its end, to its exit or to the run deadline. It runs
 * beside the test, so a loopback server the test holds can answer it.
 */
function runProcess(
	program: string,
	args: readonly string[],
	env: NodeJS.ProcessEnv,
): Promise<ProcessResult> {
	return new Promise((resolve, reject) => {
		const child = spawn(program, args, {
			env,
			stdio: ['ignore', 'pipe', 'pipe'],
			windowsHide: true,
		});
		let stdout = '';
		let stderr = '';
		child.stdout.setEncoding('utf8');
		child.stderr.setEncoding('utf8');
		child.stdout.on('data', (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk: string) => {
			stderr += chunk;
		});
		const deadline = setTimeout(() => child.kill(), RUN_DEADLINE_MS);
		child.on('error', (error) => {
			clearTimeout(deadline);
			reject(error);
		});
		child.on('close', (status) => {
			clearTimeout(deadline);
			resolve({ status, stdout, stderr });
		});
	});
}

/** This process's environment without Orchbee, proxy or locale variables, with `extra` added. */
function isolatedEnvironment(extra: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {};
	for (const [name, value] of Object.entries(process.env)) {
		const upper = name.toUpperCase();
		if (
			upper.startsWith('ORCHBEE_') ||
			upper.endsWith('_PROXY') ||
			['LC_ALL', 'LC_MESSAGES', 'LANG'].includes(upper)
		) {
			continue;
		}
		env[name] = value;
	}
	return { ...env, ...extra };
}

/**
 * Answers each path of `statuses` with its status, and every other path with 404, on a loopback
 * port for as long as `body` runs.
 */
async function withLoopbackServer<T>(
	statuses: Readonly<Record<string, number>>,
	body: (origin: string) => Promise<T>,
): Promise<T> {
	const server = createServer((request, response) => {
		response.writeHead(statuses[request.url ?? ''] ?? 404);
		response.end();
	});
	await new Promise<void>((resolve) => {
		server.listen(0, '127.0.0.1', resolve);
	});
	try {
		const address = server.address();
		if (address === null || typeof address === 'string') {
			throw new Error('Expected the loopback server to listen on a TCP port.');
		}
		return await body(`http://127.0.0.1:${address.port}`);
	} finally {
		await new Promise<void>((resolve) => {
			server.close(() => resolve());
		});
	}
}

/**
 * Runs the whole install.sh with the test feed `feedUrl` and a `uname` that names Linux on x86_64,
 * so that it reaches its downloads on any host.
 */
async function runInstallShMain(
	toolchain: PosixShellToolchain,
	feedUrl: string,
): Promise<ProcessResult> {
	const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-sh-main-test-'));
	try {
		const stubBin = path.join(scratch, 'stub-bin');
		mkdirSync(stubBin);
		writeExecutableScript(
			path.join(stubBin, 'uname'),
			'#!/bin/sh\nif [ "${1:-}" = -m ]; then echo x86_64; else echo Linux; fi\n',
		);
		const pathEnv = prependPath(stubBin, toolchain.pathEnv);
		return await runProcess(
			toolchain.sh,
			[toPosixPath(INSTALL_SCRIPT)],
			isolatedEnvironment({
				LC_ALL: 'en_US.UTF-8',
				ORCHBEE_INSTALL_SH_FEED: feedUrl,
				TMPDIR: toPosixPath(scratch),
				PATH: pathEnv,
				...(process.platform === 'win32' ? { Path: pathEnv } : {}),
			}),
		);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

// A 403 rather than a 5xx answer, which curl's --retry would repeat after waiting.
describe('install.sh downloads', { timeout: 3 * RUN_DEADLINE_MS }, () => {
	it('exits 10 when a download fails and 1 when the feed names no release', async () => {
		const toolchain = requirePosixShellToolchain();
		const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-sh-feed-test-'));
		try {
			const missing = await runInstallShMain(
				toolchain,
				pathToFileURL(path.join(scratch, 'missing', 'feed.json')).href,
			);
			expect(missing.status).toBe(10);
			expect(missing.stderr).toContain('Could not download the feed document');
		} finally {
			rmSync(scratch, { recursive: true, force: true });
		}
		await withLoopbackServer({ '/refused/feed.json': 403 }, async (origin) => {
			const absent = await runInstallShMain(toolchain, `${origin}/absent/feed.json`);
			expect(absent.status).toBe(1);
			expect(absent.stderr).toContain('has no release');
			const refused = await runInstallShMain(toolchain, `${origin}/refused/feed.json`);
			expect(refused.status).toBe(10);
			expect(refused.stderr).toContain('answered 403');
		});
	});
});

function powerShellKeyTable(script: string, variable: 'ReleaseKeys' | 'TestKeys'): string[] {
	const table = new RegExp(`^\\$${variable} = @\\(\\n([\\s\\S]*?)^\\)$`, 'mu').exec(script);
	return [...(table?.[1] ?? '').matchAll(/'([0-9a-f]{64})'/gu)].flatMap((match) =>
		match[1] === undefined ? [] : [match[1]],
	);
}

/**
 * The PowerShell programs on PATH: Windows PowerShell 5.1 and PowerShell 7 on Windows, PowerShell 7
 * elsewhere.
 */
function findPowerShells(): string[] {
	const names = process.platform === 'win32' ? ['powershell.exe', 'pwsh.exe'] : ['pwsh'];
	const folders = (process.env['Path'] ?? process.env['PATH'] ?? '')
		.split(path.delimiter)
		.map((folder) => folder.trim().replace(/^"(.*)"$/u, '$1'))
		.filter((folder) => folder !== '');
	return names.flatMap((name) => {
		const found = folders
			.map((folder) => path.join(folder, name))
			.find((candidate) => existsSync(candidate));
		return found === undefined ? [] : [found];
	});
}

interface InstallPs1Run extends ProcessResult {
	/** The stub client's record of its arguments and of the input it read, when it ran. */
	readonly record: string | undefined;
	/** What the run left in its temporary folder. */
	readonly leftovers: readonly string[];
}

/**
 * Runs install.ps1 with the test feed `feed` and the arguments `args`: as a script block made from
 * its text, the way `irm` delivers it, or with `asFile` as a script file. The stub client exits
 * with `stubExit`.
 */
async function runInstallPs1(
	powershell: string,
	{
		feed,
		args = [],
		asFile = false,
		stubExit = 0,
	}: {
		readonly feed: string;
		readonly args?: readonly string[];
		readonly asFile?: boolean;
		readonly stubExit?: number;
	},
): Promise<InstallPs1Run> {
	const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-ps1-test-'));
	try {
		const temporary = path.join(scratch, 'tmp');
		mkdirSync(temporary);
		const record = path.join(scratch, 'record.txt');
		const argv = asFile
			? [
					'-NoProfile',
					'-NonInteractive',
					'-ExecutionPolicy',
					'Bypass',
					'-File',
					INSTALL_PS1,
					...args,
				]
			: [
					'-NoProfile',
					'-NonInteractive',
					'-Command',
					`& ([scriptblock]::Create([System.IO.File]::ReadAllText($env:OB_TEST_SCRIPT))) ${args.join(' ')}; exit $LASTEXITCODE`,
				];
		const result = await runProcess(
			powershell,
			argv,
			isolatedEnvironment({
				ORCHBEE_INSTALL_PS1_FEED: feed,
				OB_TEST_SCRIPT: INSTALL_PS1,
				OB_STUB_RECORD: record,
				OB_STUB_EXIT: String(stubExit),
				TEMP: temporary,
				TMP: temporary,
			}),
		);
		return {
			...result,
			record: existsSync(record) ? readFileSync(record, 'utf8') : undefined,
			leftovers: readdirSync(temporary),
		};
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

// The stand-in for a release's own client, named in the test family rather than with a release image
// name: it records its arguments and the input it read, then exits with OB_STUB_EXIT.
const STUB_CLIENT_STEM = 'ob-test-install-stub';
const STUB_CLIENT_SOURCE = `using System;
using System.IO;
public static class Program {
	public static int Main(string[] args) {
		string input = Console.In.ReadToEnd();
		File.WriteAllText(Environment.GetEnvironmentVariable("OB_STUB_RECORD"), string.Join("\\n", args) + "\\nstdin " + input.Length);
		return int.Parse(Environment.GetEnvironmentVariable("OB_STUB_EXIT"));
	}
}
`;

/** Compiles the stub client with Windows PowerShell 5.1, whose Add-Type writes console programs. */
function buildStubClient(powershell: string, directory: string): string {
	mkdirSync(directory, { recursive: true });
	const source = path.join(directory, 'stub.cs');
	const program = path.join(directory, `${STUB_CLIENT_STEM}.exe`);
	writeFileSync(source, STUB_CLIENT_SOURCE, 'utf8');
	const result = spawnSync(
		powershell,
		[
			'-NoProfile',
			'-NonInteractive',
			'-Command',
			'Add-Type -OutputType ConsoleApplication -OutputAssembly $env:OB_STUB_PROGRAM -TypeDefinition ([System.IO.File]::ReadAllText($env:OB_STUB_SOURCE))',
		],
		{
			env: { ...process.env, OB_STUB_PROGRAM: program, OB_STUB_SOURCE: source },
			encoding: 'utf8',
			timeout: RUN_DEADLINE_MS,
			windowsHide: true,
		},
	);
	if (result.status !== 0 || !existsSync(program)) {
		throw new Error(`Could not build the stub client: ${result.stderr}`);
	}
	return program;
}

const SignatureDocument = z.object({
	signatures: z.array(
		z.object({ keyId: z.string(), algorithm: z.string(), signature: z.string() }),
	),
});

/** A feed signature document holding `signatures`. */
function signatureBytes(signatures: readonly unknown[]): Buffer {
	return Buffer.from(`${JSON.stringify({ signatures })}\n`, 'utf8');
}

/** A feed signature document over `feed` by the test key of signature.rs. */
function signWithTestKey(feed: Buffer): Buffer {
	const file = readFileSync(path.join(FIXTURES_DIRECTORY, 'test-only-signing-key.pem'), 'utf8');
	const pem = file.slice(file.indexOf('-----BEGIN'));
	const privateKey = createPrivateKey(pem);
	const spki = createPublicKey(pem).export({ format: 'der', type: 'spki' });
	const keyId = createHash('sha256')
		.update(spki.subarray(spki.length - 32))
		.digest('hex')
		.slice(0, 16);
	const signature = sign(
		null,
		Buffer.concat([Buffer.from('orchbee-update-feed-v1\n', 'utf8'), feed]),
		privateKey,
	).toString('base64');
	return signatureBytes([{ keyId, algorithm: 'ed25519', signature }]);
}

/**
 * Writes the windows-x86_64 release `version` into `directory` as a test profile publishes it: the
 * zip holding `client` in its release folder, and the feed pair signed by the test key, naming the
 * archive beside it. Returns the feed's file address.
 */
function writeWindowsRelease(directory: string, client: string, version: string): string {
	const folder = `${STUB_CLIENT_STEM}-${version}-windows-x86_64`;
	const build = path.join(directory, 'build');
	mkdirSync(path.join(build, folder), { recursive: true });
	copyFileSync(client, path.join(build, folder, path.basename(client)));
	const archive = path.join(directory, `${folder}.zip`);
	const tar = spawnSync(
		path.join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe'),
		['--format', 'zip', '-c', '-f', archive, '-C', build, folder],
		{ encoding: 'utf8', windowsHide: true },
	);
	if (tar.status !== 0) throw new Error(`tar exited ${tar.status}: ${tar.stderr}`);
	rmSync(build, { recursive: true, force: true });
	const bytes = readFileSync(archive);
	const feed = Buffer.from(
		JSON.stringify({
			schemaVersion: 1,
			product: 'orchbee',
			channel: 'stable',
			platform: 'windows-x86_64',
			version,
			buildId: 'test.1',
			manifest: { sha256: '0'.repeat(64) },
			archive: {
				format: 'zip',
				url: `${folder}.zip`,
				size: bytes.length,
				sha256: createHash('sha256').update(bytes).digest('hex'),
			},
		}),
		'utf8',
	);
	writeFileSync(path.join(directory, 'feed.json'), feed);
	writeFileSync(path.join(directory, 'feed.json.sig'), signWithTestKey(feed));
	return pathToFileURL(path.join(directory, 'feed.json')).href;
}

interface FeedSignatureCase {
	readonly feed: Buffer;
	readonly signature: Buffer;
	/** ORCHBEE_INSTALL_PS1_FEED as the script read it: empty for orchbee.com's feed. */
	readonly testFeed: string;
	readonly chinese?: boolean;
}

const FeedSignatureOutcomes = z.array(z.object({ code: z.number(), line: z.string() }));

/**
 * Runs install.ps1's own feed signature check on every case with `verifier`, in one PowerShell, and
 * returns each case's exit code and line. The script up to its main part defines its steps; the
 * cases run in place of the main part.
 */
function runFeedSignatureChecks(
	powershell: string,
	verifier: { readonly kind: 'openssl' | 'node'; readonly program: string },
	cases: readonly FeedSignatureCase[],
): z.infer<typeof FeedSignatureOutcomes> {
	const scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-ps1-signature-test-'));
	try {
		const folders = cases.map((signatureCase, index) => {
			const folder = path.join(scratch, String(index));
			mkdirSync(folder);
			writeFileSync(path.join(folder, 'feed.json'), signatureCase.feed);
			writeFileSync(path.join(folder, 'feed.json.sig'), signatureCase.signature);
			return { folder, testFeed: signatureCase.testFeed, chinese: signatureCase.chinese ?? false };
		});
		const source = readFileSync(INSTALL_PS1, 'utf8');
		const main = source.indexOf('\n$Outcome = @{');
		if (main < 0) throw new Error('Expected the main part of install.ps1 to start at $Outcome.');
		const harness = path.join(scratch, 'harness.ps1');
		const casesFile = path.join(scratch, 'cases.json');
		const resultsFile = path.join(scratch, 'results.json');
		writeFileSync(casesFile, JSON.stringify(folders), 'utf8');
		writeFileSync(
			harness,
			`${source.slice(0, main)}
$verifier = @{ Kind = $env:OB_TEST_VERIFIER; Path = $env:OB_TEST_VERIFIER_PROGRAM }
$cases = ConvertFrom-Json ([System.IO.File]::ReadAllText($env:OB_TEST_CASES))
$results = @(foreach ($case in $cases) {
    $Run.Temporary = $case.folder
    $Run.FeedUrl = 'https://orchbee.com/update/stable/windows-x86_64/feed.json'
    $TestFeed = $case.testFeed
    $Chinese = $case.chinese
    try {
        Test-FeedSignature $verifier
        @{ code = 0; line = '' }
    } catch {
        $failure = $_.TargetObject
        if ($null -ne $failure -and $null -ne $failure.PSObject.Properties['OrchbeeInstallCode']) {
            @{ code = $failure.OrchbeeInstallCode; line = $failure.Line }
        } else {
            @{ code = -1; line = $_.Exception.Message }
        }
    }
})
[System.IO.File]::WriteAllText($env:OB_TEST_RESULTS, (ConvertTo-Json -InputObject $results), (New-Object System.Text.UTF8Encoding $false))
} $args
`,
			'utf8',
		);
		const result = spawnSync(
			powershell,
			[
				'-NoProfile',
				'-NonInteractive',
				'-Command',
				'& ([scriptblock]::Create([System.IO.File]::ReadAllText($env:OB_TEST_SCRIPT)))',
			],
			{
				env: isolatedEnvironment({
					OB_TEST_SCRIPT: harness,
					OB_TEST_CASES: casesFile,
					OB_TEST_RESULTS: resultsFile,
					OB_TEST_VERIFIER: verifier.kind,
					OB_TEST_VERIFIER_PROGRAM: verifier.program,
				}),
				encoding: 'utf8',
				timeout: RUN_DEADLINE_MS,
				windowsHide: true,
			},
		);
		if (result.error !== undefined) throw result.error;
		if (!existsSync(resultsFile)) {
			throw new Error(`The signature checks wrote no results: ${result.stderr}`);
		}
		return FeedSignatureOutcomes.parse(JSON.parse(readFileSync(resultsFile, 'utf8')));
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

const powerShells = findPowerShells();
const windowsPowerShells = process.platform === 'win32' ? powerShells : [];
const windowsPowerShell = windowsPowerShells.find(
	(program) => path.basename(program).toLowerCase() === 'powershell.exe',
);

function requireWindowsPowerShell(): string {
	if (windowsPowerShell === undefined) {
		throw new Error('Expected Windows PowerShell 5.1 on this host.');
	}
	return windowsPowerShell;
}

describe('install.ps1', { timeout: 6 * RUN_DEADLINE_MS }, () => {
	it('embeds the exact RELEASE_KEYS and TEST_KEYS from signature.rs', () => {
		const rustSource = readFileSync(SIGNATURE_SOURCE, 'utf8');
		const script = readFileSync(INSTALL_PS1, 'utf8');
		const expectedRelease = rustKeyTable(rustSource, 'RELEASE_KEYS');
		const expectedTest = rustKeyTable(rustSource, 'TEST_KEYS');
		expect(expectedRelease.length).toBeGreaterThan(0);
		expect(expectedTest.length).toBeGreaterThan(0);
		expect(powerShellKeyTable(script, 'ReleaseKeys')).toEqual(expectedRelease);
		expect(powerShellKeyTable(script, 'TestKeys')).toEqual(expectedTest);
	});

	// Windows PowerShell 5.1 reads a download without a character set as ISO-8859-1 and a script file
	// without a byte order mark in the ANSI code page; there, another byte can decode to a quotation
	// mark and end a string early.
	it('is printable ASCII, which every PowerShell reads alike', () => {
		const outside = [...readFileSync(INSTALL_PS1)].findIndex(
			(byte) => byte !== 0x09 && byte !== 0x0a && byte !== 0x0d && (byte < 0x20 || byte > 0x7e),
		);
		expect(outside).toBe(-1);
	});

	it.skipIf(powerShells.length === 0)(
		'exits 2 on malformed arguments before anything else',
		async () => {
			for (const powershell of powerShells) {
				for (const args of [['-Bogus'], ['-Version'], ['-Version', "'../x'"]]) {
					const malformed = await runInstallPs1(powershell, {
						feed: 'file:///unused/feed.json',
						args,
					});
					expect({ status: malformed.status, stdout: malformed.stdout }).toEqual({
						status: 2,
						stdout: '',
					});
					expect(malformed.stderr).toContain('Usage:');
				}
			}
		},
	);

	it.skipIf(process.platform === 'win32' || powerShells.length === 0)(
		'refuses macOS and Linux before downloading anything',
		async () => {
			for (const powershell of powerShells) {
				const refused = await runInstallPs1(powershell, { feed: 'file:///unused/feed.json' });
				expect(refused.status).toBe(1);
				expect(refused.stderr).toContain('install.sh');
			}
		},
	);
});

describe.skipIf(windowsPowerShell === undefined)(
	'install.ps1 on Windows',
	{ timeout: 8 * RUN_DEADLINE_MS },
	() => {
		let scratch = '';
		let feedUrl = '';
		beforeAll(() => {
			scratch = mkdtempSync(path.join(tmpdir(), 'orchbee-install-ps1-release-'));
			const client = buildStubClient(requireWindowsPowerShell(), path.join(scratch, 'stub'));
			feedUrl = writeWindowsRelease(path.join(scratch, 'release'), client, '0.1.0');
		}, RUN_DEADLINE_MS);
		afterAll(() => {
			if (scratch !== '') rmSync(scratch, { recursive: true, force: true });
		});

		it('checks the feed signature against the compiled keys and fails closed', () => {
			const fixtureFeed = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.signed'));
			const fixtureSig = readFileSync(path.join(FIXTURES_DIRECTORY, 'feed.json.sig'));
			const trustedEntry = SignatureDocument.parse(JSON.parse(fixtureSig.toString('utf8')))
				.signatures[0];
			expect(trustedEntry).toBeDefined();
			const tamperedFeed = Buffer.from(
				fixtureFeed.toString('utf8').replace('"fixture.1"', '"fixture.2"'),
				'utf8',
			);
			const testFeed = 'file:///test/feed.json';
			const cases: FeedSignatureCase[] = [
				{ feed: fixtureFeed, signature: fixtureSig, testFeed },
				{
					feed: readFileSync(TRACKED_WINDOWS_FEED),
					signature: readFileSync(TRACKED_WINDOWS_SIG),
					testFeed: '',
				},
				{
					feed: fixtureFeed,
					signature: signatureBytes([
						signBytes(fixtureFeed, 'orchbee-update-feed-v1'),
						trustedEntry,
					]),
					testFeed,
				},
				{ feed: fixtureFeed, signature: fixtureSig, testFeed: '' },
				{ feed: tamperedFeed, signature: fixtureSig, testFeed },
				{ feed: tamperedFeed, signature: fixtureSig, testFeed, chinese: true },
				{
					feed: fixtureFeed,
					signature: signatureBytes([signBytes(fixtureFeed, 'orchbee-update-feed-v1')]),
					testFeed,
				},
				{
					feed: fixtureFeed,
					signature: signatureBytes([
						{
							keyId: trustedEntry?.keyId,
							algorithm: 'ed25519',
							signature: signBytes(fixtureFeed, 'orchbee-release-manifest-v2').signature,
						},
					]),
					testFeed,
				},
				{ feed: fixtureFeed, signature: signatureBytes([]), testFeed },
				{
					feed: fixtureFeed,
					signature: Buffer.from(
						`{"signatures":[${JSON.stringify(trustedEntry)}],"extra":1}\n`,
						'utf8',
					),
					testFeed,
				},
				{ feed: fixtureFeed, signature: Buffer.from(' '.repeat(4097), 'utf8'), testFeed },
			];
			const verifiers: { readonly kind: 'openssl' | 'node'; readonly program: string }[] = [
				{ kind: 'node', program: process.execPath },
			];
			if (posixToolchain?.hasEd25519Openssl === true) {
				verifiers.push({
					kind: 'openssl',
					program: path.join(path.dirname(posixToolchain.sh), 'openssl.exe'),
				});
			}
			for (const powershell of windowsPowerShells) {
				for (const verifier of verifiers) {
					const outcomes = runFeedSignatureChecks(powershell, verifier, cases);
					expect(outcomes.map((outcome) => outcome.code)).toEqual([
						0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1,
					]);
					for (const [index, outcome] of outcomes.entries()) {
						if (index < 3) continue;
						expect(outcome.line).toContain(
							index === 5 ? '未安装任何内容。' : 'Nothing was installed.',
						);
					}
				}
			}
		});

		it("installs through the release's own install, passes -NoPath on and leaves no temporary folder", async () => {
			for (const powershell of windowsPowerShells) {
				const pinned = await runInstallPs1(powershell, {
					feed: feedUrl,
					args: ['-Version', '0.1.0', '-NoPath'],
				});
				expect(pinned).toMatchObject({
					status: 0,
					stderr: '',
					record: 'install\n--no-path\nstdin 0',
					leftovers: [],
				});
				const fromFile = await runInstallPs1(powershell, { feed: feedUrl, asFile: true });
				expect(fromFile).toMatchObject({
					status: 0,
					stderr: '',
					record: 'install\nstdin 0',
					leftovers: [],
				});
			}
		});

		it("ends with the exit code of the release's own install", async () => {
			for (const powershell of windowsPowerShells) {
				const failed = await runInstallPs1(powershell, { feed: feedUrl, stubExit: 5 });
				expect(failed).toMatchObject({ status: 5, record: 'install\nstdin 0', leftovers: [] });
				expect(failed.stderr).toContain('orchbee install exited 5');
			}
		});

		// A 403 rather than a 5xx answer, which curl's --retry would repeat after waiting.
		it('exits 10 when a download fails and 1 when the feed names no release', async () => {
			const withoutArchive = path.join(scratch, 'without-archive');
			mkdirSync(withoutArchive, { recursive: true });
			for (const name of ['feed.json', 'feed.json.sig']) {
				copyFileSync(path.join(scratch, 'release', name), path.join(withoutArchive, name));
			}
			await withLoopbackServer({ '/refused/feed.json': 403 }, async (origin) => {
				for (const powershell of windowsPowerShells) {
					const missingFeed = await runInstallPs1(powershell, {
						feed: pathToFileURL(path.join(scratch, 'missing', 'feed.json')).href,
					});
					expect(missingFeed.status).toBe(10);
					expect(missingFeed.stderr).toContain('Could not download the feed document');
					const missingArchive = await runInstallPs1(powershell, {
						feed: pathToFileURL(path.join(withoutArchive, 'feed.json')).href,
					});
					expect(missingArchive).toMatchObject({ status: 10, record: undefined, leftovers: [] });
					const absent = await runInstallPs1(powershell, { feed: `${origin}/absent/feed.json` });
					expect(absent.status).toBe(1);
					expect(absent.stderr).toContain('has no release');
					const refused = await runInstallPs1(powershell, { feed: `${origin}/refused/feed.json` });
					expect(refused.status).toBe(10);
					expect(refused.stderr).toContain('answered 403');
				}
			});
		});
	},
);
