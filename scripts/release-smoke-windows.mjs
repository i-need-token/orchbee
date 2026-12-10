// Proves a built Windows release on a fresh machine, one step per subcommand so that a workflow shows
// which step failed: the installer route, the website's install.ps1, the npm route, a scan for
// anything of the build's identity left behind, and the real window's Update. It installs and
// removes for real, so run it only on a disposable machine, such as a fresh CI runner, never on one
// whose Orchbee installation matters.
//
//   node scripts/release-smoke-windows.mjs install   <artifacts> --logs <absolute directory>
//   node scripts/release-smoke-windows.mjs command   <artifacts>
//   node scripts/release-smoke-windows.mjs uninstall <artifacts> --logs <absolute directory>
//   node scripts/release-smoke-windows.mjs install-script <artifacts> --work <absolute new directory>
//   node scripts/release-smoke-windows.mjs npm       <artifacts> --prefix <absolute new directory>
//   node scripts/release-smoke-windows.mjs leftovers <artifacts>
//   node scripts/release-smoke-windows.mjs update    v<version> --release <assets address>
//     --work <absolute new directory> [--stem <stem>] [--current <absolute folder>]
//   node scripts/release-smoke-windows.mjs gate      v<older version> --release <assets address>
//     --feed <absolute gate feed> --work <absolute new directory> [--stem <stem>]
//     [--mode move|restart|adopt]
//   node scripts/release-smoke-windows.mjs window-update <packaged Test window>
//     --work <absolute new directory> [--diagnostics <absolute directory>]
//
// <artifacts> is a directory `node scripts/release-artifacts.mjs collect` wrote; its release directory
// names the version and the program stem, so the same lines serve the test and the release identity.
//
// - install: the setup file with Inno Setup's silent switches exits 0 and leaves the pointer and the
//   launcher in the store root.
// - command: a new process whose `Path` is the machine value plus the user value, as a new terminal
//   gets it, finds the command in `<store root>\bin`; `--version` answers the version; `server start`
//   exits 0; `workspace create` opens a terminal running the default shell, a command sent to it
//   prints a marker that `wait-output` and `read` find, and after `workspace close` the Server counts
//   no terminal, as the uninstall that follows requires; `status` exits 0; a release build refuses
//   each withheld command with exit 4.
// - uninstall: the registered uninstaller with the silent switches exits 0, and its copy that keeps
//   running after the exit code has finished.
// - install-script: the website's install.ps1, given a copy of the row's feed that names the
//   archive beside it and is signed with the test key, runs as a script block with `-NoPath` in
//   Windows PowerShell 5.1 and then in PowerShell 7, each with its own store root, data root and
//   temporary folder in the work folder. Each exits 0; the pointer names the version with
//   `noPath`, the version's program answers `--version`, no launcher and no user `Path` entry are
//   added, the temporary folder is empty and nothing runs from the work folder. A row of another
//   platform passes without running it, since install.ps1 installs windows-x86_64 only.
// - npm: `npm install -g --offline` of the tarballs into the prefix; the first start installs the
//   carried version, `--version` answers it twice, the program's uninstall exits 0, and
//   `npm rm -g` removes the carrier.
// - leftovers: once the removal has settled, nothing of the identity remains in %LOCALAPPDATA%,
//   %APPDATA% or %TEMP%, among the uninstall registrations, or in the user `Path`; the data root stays.
// - update: a published release can be updated to, the check that runs before the update channel
//   moves (scripts/release-update-check.mjs). The version people have now is the one the website's
//   tracked update pair names (apps/website/public/update/stable/windows-x86_64/, or the folder
//   `--current` names). It is installed from its published archive by its own `install` into the
//   store root (`ORCHBEE_INSTALL_DIR`, or the default), and when both feeds carry
//   `extensions.desktop` its window archive is installed into `<store root>\desktop` with
//   `--installer-window`; then `<store root>\bin\<stem>.exe update` runs with
//   `ORCHBEE_UPDATE_FEED` naming the release's `<stem>-<version>-windows-x86_64.feed.json` in the
//   assets folder, and must activate the release (and the new window version when `desktop\` was
//   seeded). Without an older tracked version, the release's `update` fills an empty scratch store
//   beside the store root. A failure names the stage and tells the owner not to move the update
//   channel.
// - gate: one path of the release gate (proposals/platform/automatic-updates.md#the-release-gate),
//   from an older published release to the release being made, before Publish. `--release` is the
//   older release's assets address, read as `update` reads one; `--feed` is the new release's signed
//   gate copy `<stem>-<version>-windows-x86_64.gate.feed.json`, its archive and window archive
//   beside it. The older release's archive, checked against its verified feed, is installed by its
//   own `install` into a fresh store root and data root (`ORCHBEE_INSTALL_DIR`, `ORCHBEE_HOME`, or
//   the defaults), and when both feeds carry `extensions.desktop` its window archive is installed
//   into `<store root>\desktop` with `--installer-window`. Its Client starts the Session with
//   `ORCHBEE_UPDATE_FEED` naming the gate copy and opens a Workspace whose cmd.exe runs the probe: a
//   PowerShell script that prints `probe-<process id>-<n>` every 100 ms and appends
//   `<process id> <n>` to a record file in the work directory. The older Server's own automatic
//   helper must activate the new release and window version; the new release's Client must then
//   reach the same Server and read the probe's lines. With `--mode move`, the default, the probe is
//   told to end, cmd exits 0 and the Session closes its Panel; once the Server counts no terminal,
//   the gate notes the layout and connects no Client while the idle move ends the older Server. The
//   new Client then starts the Session, whose Server must run the new release with the same
//   Workspaces and Tabs. With `--mode restart` the probe keeps running while the new release's
//   `server restart` hands the Session over, and with `--mode adopt` while the gate ends the older
//   Server by its process id and the new Client starts the Session, adopting the probe's Host cold;
//   either way the new release's Server must serve the Session, the probe must go on as the same
//   process, the new Client must read its newer lines, and the layout must stay, before the probe is
//   told to end. From an older release whose helper only stages (0.1.0-beta.31 on), the helper must
//   leave the older release active and name the new one in `ready.json`; the new Client joins
//   first, and the older Client's `install <version>`, as a click on Update runs it, makes the new
//   release and window version active. The probe then keeps running in every mode: `move` waits for
//   the older Server to move its own Session, which its `session-follow` record must say it
//   started, `restart` runs the new release's `server restart` at once, and `adopt` ends the older
//   Server before the install; the same checks follow. From an older release whose Host offers
//   `handover`, when the new release's `status server` says its Worker moves that Host's terminals,
//   the probe's terminal must also move to the new release's Host, the older Hosts and Keepers must
//   exit, and one Keeper must run the new release's Terminal Host program, found by its `keep`
//   command line; the probe then goes on as before. The record must hold one process id and the
//   numbers from 1 without a gap. A failure names the stage, prints the probe record's last line
//   and the diagnostic log's tail, and says not to publish. A test build's Session is stopped at
//   the end; a release build's stays for the discarded runner.
// - window-update: the real-window Update check (scripts/release-window-update.mjs) of a packaged
//   Test window, the folder `pnpm desktop:package:test` writes below apps\desktop\out\test. The
//   store root and data root (`ORCHBEE_INSTALL_DIR`, `ORCHBEE_HOME`) lie in the work folder, and
//   with them the Session's default runtime base; every other `ORCHBEE_*` variable is dropped, the
//   window starts from the store's window entry `desktop\<stem>-desktop.exe`, and the terminal runs
//   cmd.exe. Processes are found by program path with Windows PowerShell's CIM query. The work
//   folder is deleted at the end.
//
// When an install, command, uninstall or npm step fails, it also prints whether this process runs
// elevated and the owner and access list of the store root and its parent; the program's own
// diagnostic is the standard error printed above them, or the setup log's tail. When no terminal
// opens, it names the terminal outcome `workspace create` reported, then prints the build's running
// processes, `terminal list`, the tail of the data root's daily diagnostic log, whose records hold
// only event names, tokens, counts and flags, and the cause of the last failed Terminal Host start.
//
// A test build's uninstall that runs with `ORCHBEE_TEST_REGISTRY_KEY` (`Software\ob-test-scratch\<name>`
// below HKCU) uses that scratch key's `Environment` and `Uninstall` subkeys instead of the user's, and
// so does this script; `ORCHBEE_INSTALL_DIR` and `ORCHBEE_HOME` move the store and data roots for both.
//
// Exit codes: 0 the step passed; 1 it failed; 2 malformed arguments.
import { spawnSync } from 'node:child_process';
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { readRelease } from './package-npm.mjs';
import { feedName, gateFeed } from './release-feed.mjs';
import {
	diagnosticLogTail,
	gateFailureAdvice,
	logTail,
	newestDiagnosticLog,
	parseGateArguments,
	parseUpdateArguments,
	runGatePath,
	StepFailure,
	updateCheck,
	updateFailureAdvice,
	UsageError,
} from './release-update-check.mjs';
import {
	parseWindowUpdateArguments,
	startDetached,
	windowUpdateCheck,
	windowUpdateFailureAdvice,
} from './release-window-update.mjs';
import { FEED_DOMAIN, loadKey, signatureDocument } from './sign-release-manifest.mjs';

const usage =
	'Usage: node scripts/release-smoke-windows.mjs <install|uninstall> <artifacts> --logs <absolute directory>\n' +
	'       node scripts/release-smoke-windows.mjs <command|leftovers> <artifacts>\n' +
	'       node scripts/release-smoke-windows.mjs install-script <artifacts> --work <absolute new directory>\n' +
	'       node scripts/release-smoke-windows.mjs npm <artifacts> --prefix <absolute new directory>\n' +
	'       node scripts/release-smoke-windows.mjs update v<version> --release <assets address> --work <absolute new directory> [--stem <stem>] [--current <absolute folder>]\n' +
	'       node scripts/release-smoke-windows.mjs gate v<older version> --release <assets address> --feed <absolute gate feed> --work <absolute new directory> [--stem <stem>]\n' +
	'       node scripts/release-smoke-windows.mjs window-update <packaged Test window> --work <absolute new directory> [--diagnostics <absolute directory>]';
const installScript = fileURLToPath(new URL('../apps/website/public/install.ps1', import.meta.url));
const testSigningKey = fileURLToPath(
	new URL(
		'../apps/orchbee/src/cli/update/tests/fixtures/test-only-signing-key.pem',
		import.meta.url,
	),
);
// Each command a person runs gets this long; an install or a removal gets longer.
const commandDeadline = 120_000;
// A new terminal's first shell on a fresh machine gets this long to appear, and then to answer.
const terminalDeadline = 60_000;
const terminalPoll = 500;
const setupDeadline = 600_000;
// The uninstaller's copy and the Client's deferred file removal finish about a minute after exit.
const settleDeadline = 180_000;
const settleInterval = 3_000;
// The release surfaces a release build withholds (apps/orchbee/src/invocation/grammar/release.rs);
// a refusal exits 4.
const withheldCommands = [['plugin'], ['popup'], ['channel']];
const withheldStatus = 4;
const silentSwitches = ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'];
// Bounds of the name scan below each profile folder.
const scanDepth = 8;
const scanEntries = 500_000;
// The one Windows platform the update check and the release gate update.
const updatePlatform = 'windows-x86_64';

function system32(program) {
	return path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', program);
}

function sleep(milliseconds) {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function samePath(left, right) {
	return path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase();
}

function inside(parent, child) {
	const relative = path.relative(path.resolve(parent), path.resolve(child));
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function log(line) {
	process.stdout.write(`${line}\n`);
}

/** Everything the steps need to know about the build, read from the collected artifacts. */
function readIdentity(artifacts) {
	const entries = readdirSync(artifacts, { withFileTypes: true });
	const releases = entries.filter(
		(entry) => entry.isDirectory() && existsSync(path.join(artifacts, entry.name, 'release.json')),
	);
	const setups = entries.filter((entry) => entry.isFile() && entry.name.endsWith('-setup.exe'));
	if (releases.length !== 1 || setups.length !== 1)
		throw new StepFailure(`${artifacts} must hold one release directory and one setup file`);
	const releaseDirectory = path.join(artifacts, releases[0].name);
	const { version } = JSON.parse(readFileSync(path.join(releaseDirectory, 'release.json'), 'utf8'));
	const { stem, manifest } = readRelease(releaseDirectory, version);
	if (manifest.platform !== 'windows-x86_64' && manifest.platform !== 'windows-aarch64')
		throw new StepFailure(`${manifest.platform} is not a Windows release`);
	const release = stem === 'orchbee';
	// The installer's names: a release is `Orchbee`; a test build uses its stem in every name.
	const displayName = release ? 'Orchbee' : stem;
	const environment = process.env;
	const programs = environment.LOCALAPPDATA ?? '';
	const storeRoot = environment.ORCHBEE_INSTALL_DIR ?? path.join(programs, 'Programs', displayName);
	const dataRoot = environment.ORCHBEE_HOME ?? path.join(environment.USERPROFILE ?? '', `.${stem}`);
	const scratchKey = release ? undefined : environment.ORCHBEE_TEST_REGISTRY_KEY;
	const keyRoot = scratchKey === undefined ? undefined : `HKCU\\${scratchKey}`;
	return {
		artifacts,
		version,
		stem,
		release,
		platform: manifest.platform,
		displayName,
		setup: path.join(artifacts, setups[0].name),
		tarballs: entries
			.filter((entry) => entry.isFile() && entry.name.endsWith('.tgz'))
			.map((entry) => path.join(artifacts, entry.name)),
		storeRoot,
		dataRoot,
		// Inno Setup always registers under the user's own key; only the program honours the scratch key.
		installerRegistration: `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\com.${stem}.desktop_is1`,
		uninstallKey:
			keyRoot === undefined
				? 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
				: `${keyRoot}\\Uninstall`,
		environmentKey: keyRoot === undefined ? 'HKCU\\Environment' : `${keyRoot}\\Environment`,
	};
}

/**
 * Runs one program and returns its status and output; a missing program or a timeout fails. An
 * installer or uninstaller shares this process's output instead, so that a helper it leaves running
 * cannot hold a pipe open until the deadline.
 */
function run(
	program,
	argv,
	{ env = process.env, deadline = commandDeadline, quiet = false, capture = true } = {},
) {
	const result = spawnSync(program, argv, {
		encoding: 'utf8',
		env,
		stdio: capture ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
		timeout: deadline,
		windowsHide: true,
	});
	if (result.error !== undefined)
		throw new StepFailure(`${program} ${argv.join(' ')}: ${result.error.message}`);
	if (!quiet) {
		if (result.stdout) process.stdout.write(result.stdout);
		if (result.stderr) process.stdout.write(result.stderr);
	}
	return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/** One registry value as `reg query` reports it, or undefined when the key or value is absent. */
function readRegistryValue(key, name) {
	const result = spawnSync(system32('reg.exe'), ['query', key, '/v', name], {
		encoding: 'utf8',
		windowsHide: true,
	});
	if (result.status !== 0) return undefined;
	for (const line of result.stdout.split(/\r?\n/u)) {
		const match = /^\s+(.+?)\s{4}(REG_\w+)\s{4}(.*)$/u.exec(line);
		if (match !== null && match[1].toLowerCase() === name.toLowerCase())
			return { type: match[2], data: match[3] };
	}
	return { type: 'REG_SZ', data: '' };
}

function registryKeyExists(key) {
	return spawnSync(system32('reg.exe'), ['query', key], { windowsHide: true }).status === 0;
}

/** The names of the direct subkeys of `key`. */
function registrySubkeys(key) {
	const result = spawnSync(system32('reg.exe'), ['query', key], {
		encoding: 'utf8',
		windowsHide: true,
	});
	if (result.status !== 0) return [];
	// `reg query` prints each subkey by its full name, with the hive spelled out.
	const prefix = `${key.replace(/^HKCU\\/iu, 'HKEY_CURRENT_USER\\')}\\`.toLowerCase();
	return result.stdout
		.split(/\r?\n/u)
		.filter((line) => line.toLowerCase().startsWith(prefix))
		.map((line) => line.slice(prefix.length));
}

/** `%NAME%` references expanded from this process's environment, as Windows expands REG_EXPAND_SZ. */
function expand(value) {
	return value.replace(/%([^%]+)%/gu, (whole, name) => {
		const key = Object.keys(process.env).find((each) => each.toLowerCase() === name.toLowerCase());
		return key === undefined ? whole : process.env[key];
	});
}

function pathEntries(value) {
	return value
		.split(';')
		.map((entry) => entry.trim().replace(/^"(.*)"$/u, '$1'))
		.filter((entry) => entry !== '');
}

function userPath(identity) {
	const value = readRegistryValue(identity.environmentKey, 'Path');
	if (value === undefined) return '';
	return value.type === 'REG_EXPAND_SZ' ? expand(value.data) : value.data;
}

/** This environment with `Path` replaced, whatever the spelling of its name. */
function withPath(value) {
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'path'),
	);
	env.Path = value;
	return env;
}

/** The environment a newly started terminal gets: the machine `Path`, then the user's. */
function newTerminalEnvironment(identity) {
	const machine = readRegistryValue(
		'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment',
		'Path',
	);
	const machinePath = machine === undefined ? '' : expand(machine.data);
	return withPath([machinePath, userPath(identity)].filter((part) => part !== '').join(';'));
}

/** Runs `<stem> <argv>` through cmd.exe, which looks the command up in `env`'s `Path` as a person's shell does. */
function runCommand(identity, argv, env, deadline, quiet = false) {
	if (!quiet) log(`> ${identity.stem} ${argv.join(' ')}`);
	return run(system32('cmd.exe'), ['/d', '/c', identity.stem, ...argv], { env, deadline, quiet });
}

/** Runs `<stem> <argv> --format json`; `document` is the parsed output, or null when it is not JSON. */
function runJson(identity, argv, env, quiet = false) {
	const result = runCommand(identity, [...argv, '--format', 'json'], env, commandDeadline, quiet);
	try {
		return { ...result, document: JSON.parse(result.stdout) };
	} catch {
		return { ...result, document: null };
	}
}

/** The id of the terminal bound to `panelId`, polled until the Server reports one or the deadline. */
function boundTerminal(identity, env, panelId) {
	const until = Date.now() + terminalDeadline;
	for (;;) {
		const listed = runJson(identity, ['terminal', 'list'], env, true);
		const row = (listed.document?.result?.terminals ?? []).find(
			(each) => each.boundTo?.panelId === panelId,
		);
		if (listed.status === 0 && typeof row?.terminalId === 'string') return row.terminalId;
		if (Date.now() >= until) {
			process.stdout.write(`${listed.stdout}${listed.stderr}`);
			throw new StepFailure(
				`No terminal could be opened: panel ${panelId} has no terminal after ${terminalDeadline} ms`,
			);
		}
		sleep(terminalPoll);
	}
}

/**
 * Opens a terminal through the CLI, runs one command in its default shell, reads the output back
 * and closes it. The command computes part of its marker, `Write-Output smoke-$(6*7)-<nonce>`, so
 * the echoed command line never holds the marker and only the shell's output can match it.
 */
function terminalRoundTrip(identity, env) {
	const nonce = `${process.pid.toString(36)}${Date.now().toString(36)}`;
	const marker = `smoke-42-${nonce}`;
	const created = runJson(identity, ['workspace', 'create'], env);
	const workspace = created.document?.result?.workspace?.result;
	if (
		created.status !== 0 ||
		typeof workspace?.workspaceId !== 'string' ||
		typeof workspace?.panelId !== 'string'
	) {
		const fact = workspace?.terminal;
		const outcome =
			fact === undefined
				? 'no terminal outcome'
				: `terminal ${fact.outcome}${fact.reason ? ` (${fact.reason})` : ''}`;
		throw new StepFailure(
			`No terminal could be opened: workspace create exited ${created.status}, ${outcome}`,
		);
	}
	const terminal = boundTerminal(identity, env, workspace.panelId);
	log(`Terminal ${terminal} is open in Workspace ${workspace.workspaceId}`);
	// Any text on the screen means the shell has started and printed its prompt.
	const started = runCommand(
		identity,
		['terminal', 'wait-output', terminal, '--regex', '\\S', '--timeout', String(terminalDeadline)],
		env,
	);
	expectStatus(started, 0, 'terminal wait-output for the shell');
	const text = `Write-Output smoke-$(6*7)-${nonce}`;
	expectStatus(
		runCommand(identity, ['terminal', 'send', terminal, '--text', text, '--enter'], env),
		0,
		'terminal send',
	);
	const answered = runCommand(
		identity,
		['terminal', 'wait-output', terminal, '--match', marker, '--timeout', String(terminalDeadline)],
		env,
	);
	const read = runJson(
		identity,
		['terminal', 'read', terminal, '--source', 'recent', '--lines', '50'],
		env,
	);
	expectStatus(answered, 0, `terminal wait-output for ${marker}`);
	expectStatus(read, 0, 'terminal read');
	if (!String(read.document?.result?.content?.text ?? '').includes(marker))
		throw new StepFailure(`terminal read does not show ${marker}`);
	expectStatus(
		runCommand(identity, ['workspace', 'close', workspace.workspaceId, '--confirm'], env),
		0,
		'workspace close',
	);
	const ended = terminalsEnded(identity, env);
	log(
		`The terminal printed ${marker}, read back through the CLI, and ended ${ended} ms after close.`,
	);
}

/**
 * Waits until the Server counts no terminal, as an uninstall requires: closing a Workspace ends its
 * terminal, though not at once. Returns how long that took.
 */
function terminalsEnded(identity, env) {
	const start = Date.now();
	for (;;) {
		const status = runJson(identity, ['status', 'server'], env, true);
		const server = (status.document?.result?.server?.processes ?? []).find(
			(each) => each.role === 'server',
		);
		if (status.status === 0 && server?.terminals === 0) return Date.now() - start;
		if (Date.now() - start >= terminalDeadline) {
			process.stdout.write(`${status.stdout}${status.stderr}`);
			throw new StepFailure(
				`The Server still counts ${server?.terminals ?? 'unknown'} terminals ${terminalDeadline} ms after workspace close`,
			);
		}
		sleep(terminalPoll);
	}
}

/**
 * The cause the Worker recorded for its last failed Terminal Host start (`host-start-failed`: the
 * stage, error kind, operating-system error code, Host exit code and elapsed milliseconds), or
 * undefined when the newest log holds none.
 */
function hostStartCause(identity) {
	const file = newestDiagnosticLog(identity.dataRoot);
	if (file === undefined) return undefined;
	const record = readFileSync(file, 'utf8')
		.split(/\r?\n/u)
		.findLast((line) => line.includes('"event":"host-start-failed"'));
	if (record === undefined) return undefined;
	let fields;
	try {
		fields = JSON.parse(record).fields ?? {};
	} catch {
		return record;
	}
	const parts = [`stage ${fields.stage ?? 'unrecorded'}`, `error ${fields.error ?? 'unrecorded'}`];
	if (fields.osError !== undefined) parts.push(`OS error ${fields.osError}`);
	if (fields.hostExit !== undefined) parts.push(`Host exit code ${fields.hostExit}`);
	if (fields.elapsedMs !== undefined) parts.push(`after ${fields.elapsedMs} ms`);
	return parts.join(', ');
}

/**
 * What explains a terminal that did not open: which of the build's processes still run, the
 * Server's terminals, and the processes' own records.
 */
function terminalFacts(identity, env) {
	// A process that is ending gets a moment to leave the process list.
	sleep(2_000);
	const tasks = run(system32('tasklist.exe'), ['/fo', 'csv', '/nh'], { quiet: true });
	const own = tasks.stdout
		.split(/\r?\n/u)
		.filter((line) => line.toLowerCase().startsWith(`"${identity.stem}`));
	log(`Running ${identity.stem} processes:\n${own.length === 0 ? '  none' : own.join('\n')}`);
	runCommand(identity, ['terminal', 'list'], env);
	log(`Diagnostic log:\n${diagnosticLogTail(identity.dataRoot)}`);
	const cause = hostStartCause(identity);
	if (cause !== undefined) log(`Terminal Host start failed: ${cause}`);
}

/** Whether this process runs elevated, read from the integrity level of its token. */
function elevation() {
	const result = spawnSync(system32('whoami.exe'), ['/groups', '/fo', 'csv', '/nh'], {
		encoding: 'utf8',
		windowsHide: true,
	});
	const levels = [
		['S-1-16-16384', 'yes (system integrity)'],
		['S-1-16-12288', 'yes (high integrity)'],
		['S-1-16-8192', 'no (medium integrity)'],
	];
	const found = levels.find(([sid]) => (result.stdout ?? '').includes(`"${sid}"`));
	return found === undefined ? 'unknown' : found[1];
}

// Prints the owner and every access entry of the folder SMOKE_ACL_PATH names, each account by name
// and SID; a path passed in the environment needs no quoting. It calls .NET directly, since Windows
// PowerShell started from PowerShell 7 inherits a module path from which Get-Acl does not load.
const aclScript = `
$ErrorActionPreference = 'Stop'
$target = $env:SMOKE_ACL_PATH
if (-not [IO.Directory]::Exists($target)) { '  does not exist'; return }
$acl = [IO.Directory]::GetAccessControl($target)
function Name($sid) { try { $sid.Translate([Security.Principal.NTAccount]).Value } catch { '?' } }
$owner = $acl.GetOwner([Security.Principal.SecurityIdentifier])
"  owner $(Name $owner) $($owner.Value)"
"  inheritance from the parent $(if ($acl.AreAccessRulesProtected) { 'blocked' } else { 'kept' })"
foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
	$sid = $rule.IdentityReference
	$notes = @()
	if ($rule.IsInherited) { $notes += 'inherited' }
	if ($rule.PropagationFlags -band 2) { $notes += 'children only' }
	"  $($rule.AccessControlType) $(Name $sid) $($sid.Value) $($rule.FileSystemRights) $($notes -join ', ')"
}`;

/** The facts a failed route needs beside the program's own diagnostic. */
function failureFacts(identity) {
	log(`Elevated: ${elevation()}`);
	for (const folder of [identity.storeRoot, path.dirname(identity.storeRoot)]) {
		const result = spawnSync(
			system32(path.join('WindowsPowerShell', 'v1.0', 'powershell.exe')),
			['-NoProfile', '-NonInteractive', '-Command', aclScript],
			{
				encoding: 'utf8',
				env: { ...process.env, SMOKE_ACL_PATH: folder },
				timeout: commandDeadline,
				windowsHide: true,
			},
		);
		const facts = (result.stdout || result.stderr || '  unreadable').trimEnd();
		log(`${folder}:\n${facts}`);
	}
}

function expectStatus(result, expected, what) {
	if (result.status !== expected)
		throw new StepFailure(`${what} exited ${result.status}, expected ${expected}`);
}

function expectVersion(identity, result, what) {
	expectStatus(result, 0, what);
	const answer = result.stdout.trim().split(/\s+/u).at(-1);
	if (answer !== identity.version)
		throw new StepFailure(
			`${what} answered ${JSON.stringify(answer)}, expected ${identity.version}`,
		);
}

function install(identity, logs) {
	mkdirSync(logs, { recursive: true });
	const logFile = path.join(logs, 'setup.log');
	log(`> ${path.basename(identity.setup)} ${silentSwitches.join(' ')}`);
	const result = run(identity.setup, [...silentSwitches, `/LOG=${logFile}`], {
		deadline: setupDeadline,
		capture: false,
	});
	if (result.status !== 0)
		throw new StepFailure(`Setup exited ${result.status}\n${logTail(logFile)}`);
	// The window entry the Start menu shortcut names, which the window installer helper places.
	const entry = path.join('desktop', `${identity.stem}-desktop.exe`);
	for (const required of ['active.json', path.join('bin', `${identity.stem}.exe`), entry]) {
		if (!existsSync(path.join(identity.storeRoot, required)))
			throw new StepFailure(`Setup left no ${required} in ${identity.storeRoot}`);
	}
	if (!registryKeyExists(identity.installerRegistration))
		throw new StepFailure(`Setup registered no ${identity.installerRegistration}`);
	log(`Installed ${identity.stem} ${identity.version} into ${identity.storeRoot}`);
}

function command(identity) {
	const env = newTerminalEnvironment(identity);
	const where = run(system32('where.exe'), [identity.stem], { env, quiet: true });
	const found = where.stdout.split(/\r?\n/u).find((line) => line !== '');
	const launcher = path.join(identity.storeRoot, 'bin', `${identity.stem}.exe`);
	if (where.status !== 0 || found === undefined)
		throw new StepFailure(`A new terminal does not find ${identity.stem} on the user Path`);
	if (!samePath(found, launcher))
		throw new StepFailure(`A new terminal finds ${found} first, not ${launcher}`);
	log(`A new terminal finds ${found}`);
	expectVersion(identity, runCommand(identity, ['--version'], env), '--version');
	expectStatus(runCommand(identity, ['server', 'start'], env), 0, 'server start');
	try {
		terminalRoundTrip(identity, env);
	} catch (error) {
		if (error instanceof StepFailure) terminalFacts(identity, env);
		throw error;
	}
	expectStatus(runCommand(identity, ['status'], env), 0, 'status');
	if (!identity.release) {
		log('Withheld commands: a test build offers them, so only a release build is checked.');
		return;
	}
	for (const words of withheldCommands)
		expectStatus(runCommand(identity, words, env), withheldStatus, words.join(' '));
}

function uninstall(identity, logs) {
	mkdirSync(logs, { recursive: true });
	const registered = readRegistryValue(identity.installerRegistration, 'UninstallString');
	if (registered === undefined || registered.data === '')
		throw new StepFailure(`No uninstaller is registered at ${identity.installerRegistration}`);
	const uninstaller = registered.data.trim().replace(/^"([^"]+)".*$/u, '$1');
	const logFile = path.join(logs, 'uninstall.log');
	log(`> ${uninstaller} ${silentSwitches.join(' ')}`);
	const result = run(uninstaller, [...silentSwitches, `/LOG=${logFile}`], {
		deadline: setupDeadline,
		capture: false,
	});
	if (result.status !== 0)
		throw new StepFailure(`The uninstaller exited ${result.status}\n${logTail(logFile)}`);
	// The uninstaller answers from a copy of itself that goes on removing after the exit code.
	const until = Date.now() + settleDeadline;
	while (existsSync(uninstaller) && Date.now() < until) sleep(1_000);
	if (existsSync(uninstaller))
		throw new StepFailure(`${uninstaller} is still there\n${logTail(logFile)}`);
	log(logTail(logFile, 20));
}

/**
 * The website's install.ps1 against a local copy of the row's feed, as a remote install runs it: a
 * script block with `-NoPath`, once in Windows PowerShell 5.1 and once in PowerShell 7, each into
 * its own store root, data root and temporary folder under the work folder.
 */
function installScriptStep(identity, work) {
	if (identity.platform !== updatePlatform) {
		log(`install.ps1 installs ${updatePlatform} only, so ${identity.platform} has nothing to run.`);
		return;
	}
	const served = path.join(work, 'served');
	mkdirSync(served);
	// The gate copy names the archive by its bare name, served beside it. The test key signs it,
	// which install.ps1 accepts only from the test feed it is given.
	const feed = gateFeed(
		readFileSync(
			path.join(identity.artifacts, feedName(identity.stem, identity.version, updatePlatform)),
		),
	);
	writeFileSync(path.join(served, 'feed.json'), feed);
	writeFileSync(
		path.join(served, 'feed.json.sig'),
		signatureDocument(feed, [loadKey(readFileSync(testSigningKey, 'utf8'))], FEED_DOMAIN),
	);
	const archive = `${identity.stem}-${identity.version}-${updatePlatform}.zip`;
	copyFileSync(path.join(identity.artifacts, archive), path.join(served, archive));
	const userPathBefore = userPath(identity);
	const shells = [
		['Windows PowerShell 5.1', system32(path.join('WindowsPowerShell', 'v1.0', 'powershell.exe'))],
		['PowerShell 7', 'pwsh.exe'],
	];
	for (const [index, [name, shell]] of shells.entries()) {
		const folder = path.join(work, `run-${index + 1}`);
		const storeRoot = path.join(folder, 'store');
		const temporary = path.join(folder, 'tmp');
		mkdirSync(temporary, { recursive: true });
		const env = {
			...process.env,
			ORCHBEE_INSTALL_DIR: storeRoot,
			ORCHBEE_HOME: path.join(folder, 'home'),
			ORCHBEE_INSTALL_PS1_FEED: pathToFileURL(path.join(served, 'feed.json')).href,
			TEMP: temporary,
			TMP: temporary,
			OB_INSTALL_SCRIPT: installScript,
		};
		log(`> ${name}: install.ps1 -NoPath`);
		expectStatus(
			run(
				shell,
				[
					'-NoLogo',
					'-NoProfile',
					'-NonInteractive',
					'-Command',
					'& ([scriptblock]::Create([System.IO.File]::ReadAllText($env:OB_INSTALL_SCRIPT))) -NoPath; exit $LASTEXITCODE',
				],
				{ env, deadline: setupDeadline },
			),
			0,
			`install.ps1 in ${name}`,
		);
		const pointer = JSON.parse(readFileSync(path.join(storeRoot, 'active.json'), 'utf8'));
		if (pointer?.active?.product !== identity.version || pointer?.extensions?.noPath !== true)
			throw new StepFailure(
				`active.json in ${storeRoot} must name ${identity.version} with noPath, not ${JSON.stringify(pointer)}`,
			);
		const client = path.join(storeRoot, 'versions', identity.version, `${identity.stem}.exe`);
		expectVersion(identity, run(client, ['--version'], { env }), `${identity.stem}.exe --version`);
		const launcher = path.join(storeRoot, 'bin', `${identity.stem}.exe`);
		if (existsSync(launcher)) throw new StepFailure(`install.ps1 -NoPath left ${launcher}`);
		if (userPath(identity) !== userPathBefore)
			throw new StepFailure(
				`install.ps1 -NoPath changed the user Path in ${identity.environmentKey}`,
			);
		const left = readdirSync(temporary);
		if (left.length > 0)
			throw new StepFailure(`install.ps1 left ${left.join(', ')} in its temporary folder`);
		const running = processesIn(folder);
		if (running.length > 0)
			throw new StepFailure(`${running.length} processes still run from ${folder}`);
		rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
		log(`install.ps1 in ${name} installed ${identity.version}.`);
	}
}

function npm(identity, prefix) {
	if (!path.isAbsolute(prefix)) throw new UsageError('The npm prefix must be absolute');
	if (existsSync(prefix)) throw new StepFailure(`Refusing to install into an existing ${prefix}`);
	if (identity.tarballs.length === 0) throw new StepFailure('The artifacts hold no npm tarball');
	// npm is a command script, which only cmd.exe starts.
	const npmCommand = (argv) => {
		log(`> npm ${argv.join(' ')}`);
		return run(system32('cmd.exe'), ['/d', '/c', 'npm', ...argv], { deadline: setupDeadline });
	};
	const common = ['--global', '--offline', '--no-audit', '--no-fund', '--prefix', prefix];
	expectStatus(npmCommand(['install', ...common, ...identity.tarballs]), 0, 'npm install');
	// A global prefix on Windows holds the command shims at its top.
	const env = withPath(`${prefix};${process.env.Path ?? process.env.PATH ?? ''}`);
	expectVersion(identity, runCommand(identity, ['--version'], env, setupDeadline), 'first start');
	if (!existsSync(path.join(identity.storeRoot, 'active.json')))
		throw new StepFailure(`The first start installed nothing into ${identity.storeRoot}`);
	expectVersion(identity, runCommand(identity, ['--version'], env), '--version');
	// A release build asks a person to type the confirmation, so only its platform uninstaller's
	// helper removes it without one; a test build takes `--confirm`.
	const removal = identity.release ? ['--installer-uninstall'] : ['uninstall', '--confirm'];
	expectStatus(runCommand(identity, removal, env, setupDeadline), 0, removal.join(' '));
	const packages = [identity.stem, `@${identity.stem}/cli-win32-${process.arch}`];
	expectStatus(npmCommand(['rm', ...common, ...packages]), 0, 'npm rm');
}

/** Names of the identity below `root`, searched to a bounded depth without following links. */
function scanNames(root, needle, skip, findings) {
	if (!existsSync(root)) return;
	let visited = 0;
	const pending = [{ directory: root, depth: 0 }];
	while (pending.length > 0) {
		const { directory, depth } = pending.pop();
		let entries;
		try {
			entries = readdirSync(directory, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (++visited > scanEntries) {
				// An unfinished scan found nothing yet; it says so instead of failing or passing quietly.
				log(`Warning: the scan of ${root} stopped after ${scanEntries} entries`);
				return;
			}
			const filename = path.join(directory, entry.name);
			if (skip(filename)) continue;
			if (entry.name.toLowerCase().includes(needle)) findings.push(filename);
			else if (entry.isDirectory() && !entry.isSymbolicLink() && depth < scanDepth)
				pending.push({ directory: filename, depth: depth + 1 });
		}
	}
}

/** What remains of the identity at the places a removal must clear, cheap enough to poll. */
function quickFindings(identity) {
	const findings = [];
	if (existsSync(identity.storeRoot)) findings.push(identity.storeRoot);
	// Both the installer's registration and the program's carry the stem.
	const needle = identity.stem.toLowerCase();
	for (const name of registrySubkeys(identity.uninstallKey)) {
		if (name.toLowerCase().includes(needle)) findings.push(`${identity.uninstallKey}\\${name}`);
	}
	for (const entry of pathEntries(userPath(identity))) {
		if (entry.toLowerCase().includes(needle) || inside(identity.storeRoot, entry))
			findings.push(`user Path entry ${entry}`);
	}
	return [...new Set(findings)];
}

function leftovers(identity) {
	const until = Date.now() + settleDeadline;
	let findings = quickFindings(identity);
	while (findings.length > 0 && Date.now() < until) {
		sleep(settleInterval);
		findings = quickFindings(identity);
	}
	const needle = identity.stem.toLowerCase();
	// The data root stays until a person deletes it.
	const skip = (filename) => inside(identity.dataRoot, filename);
	for (const name of ['LOCALAPPDATA', 'APPDATA', 'TEMP']) {
		const root = process.env[name];
		if (root === undefined || !path.isAbsolute(root))
			throw new StepFailure(`%${name}% names no absolute folder`);
		scanNames(root, needle, skip, findings);
	}
	findings = [...new Set(findings)];
	if (findings.length > 0)
		throw new StepFailure(
			`Left behind by ${identity.stem}:\n${findings.map((each) => `  ${each}`).join('\n')}`,
		);
	const kept = existsSync(identity.dataRoot) ? `; the data root ${identity.dataRoot} stays` : '';
	log(`Nothing of ${identity.stem} remains${kept}.`);
}

/** The store root `stem` installs into, as the program computes it. */
function storeRootOf(stem, environment) {
	return (
		environment.ORCHBEE_INSTALL_DIR ??
		path.join(environment.LOCALAPPDATA ?? '', 'Programs', stem === 'orchbee' ? 'Orchbee' : stem)
	);
}

/** Requires `storeRoot` to run `version`: its pointer and its launcher's `--version` name it. */
function expectActive(storeRoot, stem, version, env) {
	const launcher = path.join(storeRoot, 'bin', `${stem}.exe`);
	if (!existsSync(launcher)) throw new StepFailure(`${launcher} does not exist`);
	const answer = run(launcher, ['--version'], { env }).stdout.trim();
	if (answer !== `orchbee ${version}`)
		throw new StepFailure(
			`${launcher} --version answered ${JSON.stringify(answer)}, expected "orchbee ${version}"`,
		);
	const pointer = JSON.parse(readFileSync(path.join(storeRoot, 'active.json'), 'utf8'));
	if (pointer?.active?.product !== version)
		throw new StepFailure(
			`active.json in ${storeRoot} names ${JSON.stringify(pointer?.active?.product)}, not ${version}`,
		);
	log(`${storeRoot} runs ${version}: active.json and ${stem}.exe --version agree.`);
}

/**
 * Requires `<storeRoot>\desktop` to run `version`: its pointer names it, the entry launcher is
 * placed at `desktop\<stem>-desktop.exe`, and `desktop\versions\<version>\` holds the file list
 * and packaged window executable.
 */
function expectWindowActive(storeRoot, stem, version) {
	const desktop = path.join(storeRoot, 'desktop');
	const pointer = path.join(desktop, 'active.json');
	if (!existsSync(pointer)) throw new StepFailure(`No window active.json exists in ${desktop}`);
	const parsed = JSON.parse(readFileSync(pointer, 'utf8'));
	if (parsed?.active?.product !== version)
		throw new StepFailure(
			`${pointer} names ${JSON.stringify(parsed?.active?.product)}, not the window version ${version}`,
		);
	const entry = path.join(desktop, `${stem}-desktop.exe`);
	if (!existsSync(entry)) throw new StepFailure(`No window entry ${entry} exists`);
	const stored = path.join(desktop, 'versions', version);
	for (const required of ['desktop-files.json', `${stem}-desktop.exe`]) {
		if (!existsSync(path.join(stored, required)))
			throw new StepFailure(`The window version ${stored} holds no ${required}`);
	}
	log(`${desktop} runs the window version ${version}.`);
}

/** A Client run by its path with `--format json`; `document` is the parsed output, or null. */
function clientDocument(program, argv, env, quiet = false) {
	if (!quiet) log(`> ${program} ${argv.join(' ')} --format json`);
	const result = run(program, [...argv, '--format', 'json'], { env, quiet });
	try {
		return { ...result, document: JSON.parse(result.stdout) };
	} catch {
		return { ...result, document: null };
	}
}

// The probe the gate's terminal runs: a numbered line every 100 ms on the terminal and, with its
// process id, in the record file, until the stop file appears or the bound passes.
const probeScript = `param([string]$Record, [string]$Stop, [int]$Limit)
$n = 0
while ($n -lt $Limit -and -not [IO.File]::Exists($Stop)) {
	$n++
	for ($try = 0; ; $try++) {
		try { [IO.File]::AppendAllText($Record, "$PID $n\`n"); break }
		catch { if ($try -ge 50) { throw }; Start-Sleep -Milliseconds 10 }
	}
	[Console]::Out.WriteLine("probe-$PID-$n")
	Start-Sleep -Milliseconds 100
}
`;

/**
 * How the update check and the release gate install and update on Windows: in the user's own store
 * root, or the one `ORCHBEE_INSTALL_DIR` names, with this process's environment.
 */
const windowsPort = {
	platform: updatePlatform,
	tar: system32('tar.exe'),
	client: (directory, stem) => path.join(directory, `${stem}.exe`),
	versionClient: (storeRoot, stem, version) =>
		path.join(storeRoot, 'versions', version, `${stem}.exe`),
	bundledWindowClient: (windowDirectory, stem) =>
		path.join(windowDirectory, 'resources', 'cohort', `${stem}.exe`),
	environment: () =>
		Object.fromEntries(
			Object.entries(process.env).filter(([variable]) => variable !== 'ORCHBEE_UPDATE_FEED'),
		),
	storeRoot: storeRootOf,
	updater: (storeRoot, stem) => path.join(storeRoot, 'bin', `${stem}.exe`),
	expectActive,
	expectWindowActive,
	prepareGateWork(work, stem) {
		if (existsSync(work)) throw new StepFailure(`Refusing to work in an existing ${work}`);
		const env = windowsPort.environment();
		const storeRoot = storeRootOf(stem, env);
		const dataRoot = env.ORCHBEE_HOME ?? path.join(env.USERPROFILE ?? '', `.${stem}`);
		if (existsSync(dataRoot))
			throw new StepFailure(`Refusing to start a Session in an existing data root ${dataRoot}`);
		mkdirSync(work, { recursive: true });
		return { work, env, storeRoot, dataRoot };
	},
	startProbe({ olderClient, olderEnv, work, record, stop, limit }) {
		writeFileSync(path.join(work, 'probe.ps1'), probeScript, { flag: 'wx' });
		const created = clientDocument(
			olderClient,
			['workspace', 'create', '--exec', system32('cmd.exe'), '--arg', '/D', '--cwd', work],
			olderEnv,
		);
		const workspace = created.document?.result?.workspace?.result;
		if (created.status !== 0 || typeof workspace?.panelId !== 'string')
			throw new StepFailure(`workspace create exited ${created.status}`);
		let terminal;
		for (const opened = Date.now(); terminal === undefined; sleep(terminalPoll)) {
			const listed = clientDocument(olderClient, ['terminal', 'list'], olderEnv, true);
			terminal = (listed.document?.result?.terminals ?? []).find(
				(each) => each.boundTo?.panelId === workspace.panelId,
			)?.terminalId;
			if (terminal === undefined && Date.now() - opened >= terminalDeadline)
				throw new StepFailure(
					`Panel ${workspace.panelId} has no terminal after ${terminalDeadline} ms`,
				);
		}
		const send = (argv, what) =>
			expectStatus(clientDocument(olderClient, ['terminal', ...argv], olderEnv), 0, what);
		send(
			['wait-output', terminal, '--regex', '\\S', '--timeout', String(terminalDeadline)],
			'terminal wait-output for the shell',
		);
		// cmd keeps no command history, and exit code 0 lets the Session close the probe's Panel.
		const powershell = system32(path.join('WindowsPowerShell', 'v1.0', 'powershell.exe'));
		const line = `"${powershell}" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${path.join(work, 'probe.ps1')}" "${record}" "${stop}" ${limit} & exit 0`;
		send(['send', terminal, '--text', line, '--enter'], 'terminal send');
		return terminal;
	},
	// The Session's Keepers that run version `version`'s Terminal Host program: `keep` starts one.
	// The Worker quotes every argument it passes, so the command line reads `"<program>" "keep" …`.
	keepers: (storeRoot, version) =>
		processesIn(path.join(storeRoot, 'versions', version)).filter(({ commandLine }) =>
			/^(?:"[^"]*"|\S+)\s+"?keep"?(?:\s|$)/u.test(commandLine),
		),
	finishGateSession({ sessionStarted, stem, olderClient, newClient, olderEnv }) {
		// A test build's Session ends here; a release build asks a person to type its name, and the
		// gate's runner is discarded after the path.
		if (sessionStarted && stem !== 'orchbee') {
			const client = existsSync(newClient) ? newClient : olderClient;
			run(client, ['server', 'stop', '--confirm'], { env: olderEnv, quiet: true });
		}
	},
};

// Every process whose program lies in the folder PROCESS_FOLDER names, as JSON.
const processScript = `$work = $env:PROCESS_FOLDER.TrimEnd('\\') + '\\'
$found = @(Get-CimInstance Win32_Process | Where-Object {
	$_.ExecutablePath -and $_.ExecutablePath.StartsWith($work, [StringComparison]::OrdinalIgnoreCase)
} | ForEach-Object { @{ pid = $_.ProcessId; program = $_.ExecutablePath; commandLine = [string]$_.CommandLine } })
ConvertTo-Json -Compress -InputObject $found`;

/**
 * The processes whose program lies in `work`. A window's main process runs from
 * `desktop\versions\<version>\` without Chromium's `--type=`; a window launcher is a cohort's
 * `<stem>-desktop-launcher.exe` or the entry `desktop\<stem>-desktop.exe`.
 */
function windowProcesses(work) {
	return processesIn(work).map(({ pid, program, commandLine }) => {
		const folder = path.dirname(program);
		const name = path.basename(program).toLowerCase();
		return {
			pid,
			program,
			window:
				name.endsWith('-desktop.exe') &&
				path.basename(path.dirname(folder)).toLowerCase() === 'versions' &&
				!commandLine.includes('--type='),
			launcher:
				name.endsWith('-desktop-launcher.exe') ||
				(name.endsWith('-desktop.exe') && path.basename(folder).toLowerCase() === 'desktop'),
		};
	});
}

/**
 * How the real-window Update check finds a Windows Test window's files and processes
 * (scripts/release-window-update.mjs): the store root and the data root, which holds the default
 * runtime base, lie in the work folder, and the terminal runs cmd.exe.
 */
const windowUpdatePort = {
	application: () => undefined,
	cohort: (window) => path.join(window, 'resources', 'cohort'),
	client: (folder, stem) => path.join(folder, `${stem}.exe`),
	asar: (window) => path.join(window, 'resources', 'app.asar'),
	seal: () => undefined,
	// An explicit ORCHBEE_RUNTIME_BASE must already exist and be private, so none is named: the
	// Session's runtime base is the data root's `internal\runtime`, which activation creates.
	environment: (work) => ({
		...Object.fromEntries(
			Object.entries(process.env).filter(([variable]) => !/^ORCHBEE_/iu.test(variable)),
		),
		ORCHBEE_HOME: path.join(work, 'data'),
		ORCHBEE_INSTALL_DIR: path.join(work, 'store'),
	}),
	startWindow({ env, stem, storeRoot }) {
		const desktop = path.join(storeRoot, 'desktop');
		const entry = path.join(desktop, `${stem}-desktop.exe`);
		startDetached(entry, [], { cwd: desktop, env });
		return entry;
	},
	// A Windows relaunch starts the window entry, which starts the active version.
	relaunchedProgram: ({ stem, storeRoot, version }) =>
		path.join(storeRoot, 'desktop', 'versions', version, `${stem}-desktop.exe`),
	shell: (work) => ({
		argv: ['--exec', system32('cmd.exe'), '--arg', '/D', '--cwd', work],
		ticking: 'for /L %i in (1,1,3600) do @(echo tick-%i& ping -n 2 127.0.0.1 >nul)',
	}),
	processes: windowProcesses,
};

/** Every process whose program lies in `folder`, with its program path and command line. */
function processesIn(folder) {
	// The long form, as the process list reports program paths.
	const long = existsSync(folder) ? realpathSync.native(folder) : folder;
	const result = spawnSync(
		system32(path.join('WindowsPowerShell', 'v1.0', 'powershell.exe')),
		['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', processScript],
		{
			encoding: 'utf8',
			// Windows PowerShell 5.1 started from PowerShell 7 needs its own module folder for CIM.
			env: {
				...process.env,
				PSModulePath: system32(path.join('WindowsPowerShell', 'v1.0', 'Modules')),
				PROCESS_FOLDER: long,
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: commandDeadline,
			windowsHide: true,
		},
	);
	if (result.error !== undefined || result.status !== 0)
		throw new StepFailure(
			`The process list failed: ${result.error?.message ?? `${result.stderr}`.trim()}`,
		);
	return result.stdout.trim() === '' ? [] : JSON.parse(result.stdout);
}

function parseArguments(argv) {
	const [step, artifacts, ...rest] = argv;
	if (step === 'update') return parseUpdateArguments(argv.slice(1), usage, updatePlatform);
	if (step === 'gate') return parseGateArguments(argv.slice(1), usage);
	if (step === 'window-update') return parseWindowUpdateArguments(argv.slice(1), usage);
	const options = {};
	for (let index = 0; index < rest.length; index += 2) {
		const [option, value] = [rest[index], rest[index + 1]];
		if (!['--logs', '--prefix', '--work'].includes(option) || value === undefined)
			throw new UsageError(usage);
		options[option.slice(2)] = value;
	}
	const needs = {
		install: 'logs',
		uninstall: 'logs',
		'install-script': 'work',
		npm: 'prefix',
		command: null,
		leftovers: null,
	};
	if (artifacts === undefined || !(step in needs)) throw new UsageError(usage);
	const allowed = needs[step];
	const given = Object.keys(options);
	if (given.length !== (allowed === null ? 0 : 1) || (allowed !== null && !given.includes(allowed)))
		throw new UsageError(usage);
	if (options.logs !== undefined && !path.isAbsolute(options.logs)) throw new UsageError(usage);
	if (options.work !== undefined && !path.isAbsolute(options.work)) throw new UsageError(usage);
	return { step, artifacts: path.resolve(artifacts), ...options };
}

if (
	process.argv[1] !== undefined &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	let options;
	let identity;
	let windowWork;
	const progress = { stage: 'starting' };
	try {
		if (process.platform !== 'win32') throw new StepFailure('This smoke test runs on Windows');
		options = parseArguments(process.argv.slice(2));
		if (options.step === 'update') {
			if (existsSync(options.work))
				throw new StepFailure(`Refusing to work in an existing ${options.work}`);
			mkdirSync(options.work, { recursive: true });
			updateCheck(options, progress, windowsPort, usage);
		} else if (options.step === 'window-update') {
			if (existsSync(options.work))
				throw new StepFailure(`Refusing to work in an existing ${options.work}`);
			mkdirSync(options.work, { recursive: true });
			// The long form, as the process list reports program paths.
			windowWork = realpathSync.native(options.work);
			await windowUpdateCheck(options, windowWork, progress, windowUpdatePort);
		} else if (options.step === 'gate') {
			runGatePath(options, progress, windowsPort, usage);
		} else {
			identity = readIdentity(options.artifacts);
			const steps = {
				install: () => install(identity, options.logs),
				command: () => command(identity),
				uninstall: () => uninstall(identity, options.logs),
				'install-script': () => {
					if (existsSync(options.work))
						throw new StepFailure(`Refusing to work in an existing ${options.work}`);
					mkdirSync(options.work, { recursive: true });
					installScriptStep(identity, options.work);
				},
				npm: () => npm(identity, options.prefix),
				leftovers: () => leftovers(identity),
			};
			steps[options.step]();
		}
	} catch (error) {
		process.stderr.write(`${error.message}\n`);
		process.exitCode = error instanceof UsageError ? 2 : 1;
		// The channel must not move to a release nobody could update to.
		if (options?.step === 'update' && !(error instanceof UsageError))
			process.stderr.write(updateFailureAdvice(options.version, progress.stage));
		// A failing path stops the release before Publish.
		if (options?.step === 'gate' && !(error instanceof UsageError))
			process.stderr.write(gateFailureAdvice(options.older, options.version, progress.stage));
		if (options?.step === 'window-update' && !(error instanceof UsageError))
			process.stderr.write(windowUpdateFailureAdvice(progress.stage));
		if (
			error instanceof StepFailure &&
			identity !== undefined &&
			['install', 'command', 'uninstall', 'npm'].includes(options.step)
		)
			failureFacts(identity);
	} finally {
		// The check has stopped every process of the work folder; a file a process just released may
		// stay locked for a moment.
		if (windowWork !== undefined)
			try {
				rmSync(windowWork, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
			} catch (error) {
				process.stderr.write(`${windowWork} stays: ${error.message}\n`);
			}
	}
}
