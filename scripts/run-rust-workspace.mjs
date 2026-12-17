import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { checkVerbose, runChecks } from './check-output.mjs';
import {
	clientPackage,
	heavyClientTests,
	longCommandTests,
	testParts,
} from './rust-test-parts.mjs';

const repositoryRoot = resolve(import.meta.dirname, '..');
// The gate compiles this checkout's test environment; an inherited stem, such as a release staging
// shell's, would give the processes it tests another environment's names (ORC-382).
delete process.env.ORCHBEE_ARTIFACT_STEM;
const unsafeBoundaries = Object.freeze([
	{
		name: 'orchbee-windows-console-host',
		manifest: 'crates/windows-console-host/Cargo.toml',
		crateRoot: 'crates/windows-console-host/src/lib.rs',
		cfg: 'windows',
		module: 'sys',
		system: 'crates/windows-console-host/src/sys.rs',
		systemTests: 'crates/windows-console-host/src/sys/tests.rs',
		reason: 'reviewed Win32 calls and tagged INPUT_RECORD union reads are isolated here',
	},
	{
		name: 'orchbee-local-ipc',
		manifest: 'crates/local-ipc/Cargo.toml',
		crateRoot: 'crates/local-ipc/src/lib.rs',
		cfg: 'windows',
		module: 'windows_native',
		system: 'crates/local-ipc/src/windows_native.rs',
		systemTests: 'crates/local-ipc/src/windows_native/tests.rs',
		reason: 'reviewed Win32 name queries, pipe counters, read watches and waits are isolated here',
	},
	{
		name: 'orchbee-local-runtime',
		manifest: 'crates/local-runtime/Cargo.toml',
		crateRoot: 'crates/local-runtime/src/lib.rs',
		cfg: 'windows',
		module: 'standard_rights_native',
		system: 'crates/local-runtime/src/standard_rights_native.rs',
		systemTests: 'crates/local-runtime/src/standard_rights_native/tests.rs',
		reason:
			'reviewed Win32 token restriction, attribute lists and process creation are isolated here',
	},
	{
		name: 'orchbee-local-runtime',
		manifest: 'crates/local-runtime/Cargo.toml',
		crateRoot: 'crates/local-runtime/src/lib.rs',
		cfg: 'windows',
		module: 'restart_manager_native',
		system: 'crates/local-runtime/src/restart_manager_native.rs',
		systemTests: 'crates/local-runtime/src/restart_manager_native/tests.rs',
		reason: "reviewed Restart Manager sessions and reads of a file's holders are isolated here",
	},
	{
		name: 'orchbee-local-runtime',
		manifest: 'crates/local-runtime/Cargo.toml',
		crateRoot: 'crates/local-runtime/src/lib.rs',
		cfg: 'target_os = "macos"',
		module: 'retained_spawn_native',
		system: 'crates/local-runtime/src/retained_spawn_native.rs',
		systemTests: 'crates/local-runtime/src/retained_spawn_native/tests.rs',
		reason: 'reviewed posix_spawn attributes, file actions and child waits are isolated here',
	},
	{
		name: 'orchbee-local-runtime',
		manifest: 'crates/local-runtime/Cargo.toml',
		crateRoot: 'crates/local-runtime/src/lib.rs',
		cfg: 'target_os = "macos"',
		module: 'host_capacity_native',
		system: 'crates/local-runtime/src/host_capacity_native.rs',
		systemTests: 'crates/local-runtime/src/host_capacity_native/tests.rs',
		reason: 'reviewed Mach host statistics and sysctl reads are isolated here',
	},
	{
		name: 'orchbee-local-runtime',
		manifest: 'crates/local-runtime/Cargo.toml',
		crateRoot: 'crates/local-runtime/src/lib.rs',
		cfg: 'target_os = "macos"',
		module: 'process_identity_native',
		system: 'crates/local-runtime/src/process_identity_native.rs',
		systemTests: 'crates/local-runtime/src/process_identity_native/tests.rs',
		reason:
			"reviewed libproc reads of a process's start time, program, children and open files are isolated here",
	},
	{
		name: 'orchbee-files',
		manifest: 'apps/orchbee-files/Cargo.toml',
		crateRoot: 'apps/orchbee-files/src/main.rs',
		cfg: 'windows',
		module: 'recycle_bin_native',
		system: 'apps/orchbee-files/src/recycle_bin_native.rs',
		systemTests: 'apps/orchbee-files/src/recycle_bin_native/tests.rs',
		reason: 'reviewed COM apartment, shell item and IFileOperation calls are isolated here',
	},
]);
const task = process.argv[2];
const selectedPackages = [];
const presentationArguments = [];
let part;
let local = false;
const taskArguments = process.argv.slice(3).filter((argument) => argument !== '--');
for (let index = 0; index < taskArguments.length; index += 1) {
	if (taskArguments[index] === '--package') {
		const name = taskArguments[++index];
		if (
			!['test', 'lint'].includes(task) ||
			name === undefined ||
			!/^[a-z\d][a-z\d_-]*$/u.test(name)
		)
			throw new Error('--package requires a Cargo package name and the test or lint task');
		selectedPackages.push(name);
	} else if (taskArguments[index] === '--local') {
		if (task !== 'test') throw new Error('--local requires the test task');
		local = true;
	} else if (taskArguments[index] === '--part') {
		part = taskArguments[++index];
		if (task !== 'test' || !testParts.includes(part))
			throw new Error(`--part requires the test task and one of: ${testParts.join(', ')}`);
	} else presentationArguments.push(taskArguments[index]);
}
if (part !== undefined && selectedPackages.length > 0)
	throw new Error('--part and --package select tests in different ways; pass only one');
if (part !== undefined && local)
	throw new Error('--part and --local select tests in different ways; pass only one');
const verbose = checkVerbose(presentationArguments);
const commands = new Map([
	['build', ['build', '--workspace', '--all-targets', '--all-features', '--locked']],
	['format:check', ['fmt', '--all', '--', '--check']],
	['format', ['fmt', '--all']],
	[
		'lint',
		[
			'clippy',
			'--workspace',
			'--all-targets',
			'--all-features',
			'--locked',
			'--',
			'-D',
			'warnings',
		],
	],
	[
		'test',
		['test', '--workspace', '--all-targets', '--all-features', '--locked', '--no-fail-fast'],
	],
]);
// Development dependencies re-enable test-support features under --all-targets, so only library
// and binary targets with default features compile the product shape a release build sees.
const productLint = ['clippy', '--workspace', '--locked', '--', '-D', 'warnings'];
// Members that a browser application builds, its wasm seam crate included; see
// docs/RUST.md#platform-specific-code. Clippy compiles their libraries for the browser target, so a
// native-only API fails here first; a seam crate is empty on every other target, so only this pass
// checks it.
const browserPackages = Object.freeze([
	'orchbee-client-exchange',
	'orchbee-tui',
	'orchbee-user-settings',
	'web-tui',
]);
const browserTarget = 'wasm32-unknown-unknown';
const command = commands.get(task);

if (command === undefined) {
	throw new Error(`Unknown Rust workspace task: ${task ?? '<missing>'}`);
}

const toolchain = readFileSync(resolve(repositoryRoot, 'rust-toolchain.toml'), 'utf8');
const pinnedChannel = toolchain.match(/^channel = "([^"]+)"$/mu)?.[1];
if (pinnedChannel === undefined) {
	throw new Error('rust-toolchain.toml must declare one exact channel');
}

const rustcVersion = execFileSync('rustc', ['--version'], {
	cwd: repositoryRoot,
	encoding: 'utf8',
}).trim();
if (!rustcVersion.startsWith(`rustc ${pinnedChannel} `)) {
	throw new Error(`Expected rustc ${pinnedChannel}, received ${rustcVersion}`);
}

const metadata = JSON.parse(
	execFileSync(
		'cargo',
		[
			'metadata',
			'--format-version',
			'1',
			...(task === 'lint' ? ['--all-features'] : ['--no-deps']),
			'--locked',
			'--quiet',
		],
		{
			cwd: repositoryRoot,
			encoding: 'utf8',
			maxBuffer: 16 * 1024 ** 2,
		},
	),
);

if (!Array.isArray(metadata.packages)) {
	throw new TypeError('Cargo metadata did not contain a packages array');
}

if (task === 'lint') {
	const workspacePackages = metadata.packages.filter((entry) =>
		metadata.workspace_members.includes(entry.id),
	);
	enforceApplicationCratePolicy(workspacePackages, metadata);
	enforceDependencyPolicy(workspacePackages);
	enforceAuthoredUnsafePolicy(workspacePackages);
	const legacyModules = workspacePackages
		.flatMap((entry) => legacySourceModules(join(dirname(entry.manifest_path), 'src')))
		.map((path) => relative(repositoryRoot, path).replaceAll('\\', '/'))
		.toSorted();
	if (legacyModules.length > 0) {
		throw new Error(
			`Rust source modules use name.rs beside name/; replace these mod.rs files:\n${legacyModules.join('\n')}\nSee docs/RUST.md#modules-and-visibility`,
		);
	}
}

for (const name of selectedPackages) {
	if (
		metadata.packages.filter(
			(entry) => entry.name === name && metadata.workspace_members.includes(entry.id),
		).length !== 1
	)
		throw new Error(`Unknown or ambiguous Cargo workspace package: ${name}`);
}
const workspaceArguments = selectedPackages.length
	? [...new Set(selectedPackages)].flatMap((name) => ['--package', name])
	: ['--workspace'];
// With `--package`, Clippy and the tests cover the named members. The lint task's source and
// manifest policies above always cover the whole workspace.
const scoped = (cargoArguments) =>
	cargoArguments.flatMap((argument) =>
		argument === '--workspace' ? workspaceArguments : [argument],
	);
const scopedCommand = scoped(command);
const documentationArguments = selectedPackages.length
	? metadata.packages
			.filter(
				(entry) =>
					selectedPackages.includes(entry.name) &&
					entry.targets.some(
						(target) =>
							target.doctest &&
							target.kind.some((kind) =>
								['lib', 'rlib', 'dylib', 'staticlib', 'cdylib', 'proc-macro'].includes(kind),
							),
					),
			)
			.flatMap((entry) => ['--package', entry.name])
	: ['--workspace'];

if (metadata.packages.length === 0) {
	process.stdout.write(`Verified empty Rust workspace for ${task}\n`);
} else {
	process.exitCode = await runChecks({
		name: `rust:${task}`,
		steps: [
			...(local
				? localTestCommands()
				: [
						{
							name: `cargo ${task}`,
							command: 'cargo',
							args: part === undefined ? scopedCommand : testPartCommand(part),
						},
					]),
			...(task === 'lint'
				? [
						{ name: 'cargo lint product targets', command: 'cargo', args: scoped(productLint) },
						...browserLintCommands(),
					]
				: []),
			// Of the parts, the workspace part runs every documentation test.
			...(task === 'test' &&
			documentationArguments.length &&
			(part === undefined || part === 'workspace')
				? [
						{
							name: 'cargo documentation tests',
							command: 'cargo',
							args: ['test', ...documentationArguments, '--doc', '--all-features', '--locked'],
						},
					]
				: []),
		],
		cwd: repositoryRoot,
		verbose,
	});
}

// The browser members in the lint's scope. With `--package`, only the selected ones.
function browserLintCommands() {
	const packages = browserPackages.filter(
		(name) =>
			(selectedPackages.length === 0 || selectedPackages.includes(name)) &&
			metadata.packages.some(
				(entry) => entry.name === name && metadata.workspace_members.includes(entry.id),
			),
	);
	return packages.length
		? [
				{
					name: `cargo lint ${browserTarget}`,
					command: 'cargo',
					args: [
						'clippy',
						...packages.flatMap((name) => ['--package', name]),
						'--target',
						browserTarget,
						'--locked',
						'--',
						'-D',
						'warnings',
					],
				},
			]
		: [];
}

// The local gate's tests. The terminal client's test targets start real Sessions, which several
// checkouts sharing one machine cannot afford for every change, so of the client only the unit tests
// in its binaries run; CI runs every target.
function localTestCommands() {
	const shared = ['--all-features', '--locked', '--no-fail-fast'];
	const packages = selectedPackages.length
		? [...new Set(selectedPackages)]
		: metadata.packages
				.filter((entry) => metadata.workspace_members.includes(entry.id))
				.map((entry) => entry.name);
	const others = packages.filter((name) => name !== clientPackage);
	return [
		...(others.length
			? [
					{
						name: 'cargo test',
						command: 'cargo',
						args: [
							'test',
							...others.flatMap((name) => ['--package', name]),
							'--all-targets',
							...shared,
						],
					},
				]
			: []),
		...(packages.includes(clientPackage)
			? [
					{
						name: `cargo test ${clientPackage} binaries`,
						command: 'cargo',
						args: ['test', '--package', clientPackage, '--bins', ...shared],
					},
				]
			: []),
	];
}

function testPartCommand(name) {
	const shared = ['--all-features', '--locked', '--no-fail-fast'];
	if (name === 'workspace')
		return ['test', '--workspace', '--exclude', clientPackage, '--all-targets', ...shared];
	const client = metadata.packages.find(
		(entry) => entry.name === clientPackage && metadata.workspace_members.includes(entry.id),
	);
	if (client === undefined)
		throw new Error(`Test part ${name} needs the workspace package ${clientPackage}`);
	// The client parts name the targets they run. A target kind that no part names would run in no
	// part and nobody would notice, so a new kind fails here until a part takes it.
	const unassigned = client.targets
		.flatMap((target) => target.kind)
		.find((kind) => !['bin', 'test', 'custom-build'].includes(kind));
	if (unassigned !== undefined)
		throw new Error(
			`No test part runs the ${unassigned} targets of ${clientPackage}; assign them in scripts/run-rust-workspace.mjs`,
		);
	const testTargets = client.targets
		.filter((target) => target.kind.includes('test'))
		.map((target) => target.name);
	const named = [...heavyClientTests, ...longCommandTests];
	const missing = named.find((test) => !testTargets.includes(test));
	if (missing !== undefined)
		throw new Error(
			`scripts/rust-test-parts.mjs names ${missing}, which is no test target of ${clientPackage}`,
		);
	const targets = {
		client: heavyClientTests,
		'client-long-commands': longCommandTests,
		'client-commands': testTargets.filter((test) => !named.includes(test)),
	}[name];
	const selected = [
		...(name === 'client' ? ['--bins'] : []),
		...targets.flatMap((test) => ['--test', test]),
	];
	// Cargo runs every target of the package when none is named.
	if (selected.length === 0)
		throw new Error(`Test part ${name} selects no target of ${clientPackage}`);
	return ['test', '--package', clientPackage, ...selected, ...shared];
}

function legacySourceModules(directory) {
	if (!existsSync(directory)) return [];
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return legacySourceModules(path);
		return entry.name === 'mod.rs' ? [path] : [];
	});
}

function enforceApplicationCratePolicy(workspacePackages, cargoMetadata) {
	const byRoot = new Map(
		workspacePackages.map((entry) => [relativeSource(dirname(entry.manifest_path)), entry]),
	);
	const byId = new Map(cargoMetadata.packages.map((entry) => [entry.id, entry]));
	const resolved = new Map(
		(cargoMetadata.resolve?.nodes ?? []).map((entry) => [entry.id, entry.deps]),
	);
	const internalIds = new Set();
	for (const [root, entry] of byRoot) {
		const internal = /^(apps\/([a-z\d-]+))\/crates\/([a-z\d-]+)$/u.exec(root);
		if (!internal && /^apps\/[^/]+\/crates(?:\/|$)/u.test(root))
			throw new Error(
				`${root}/Cargo.toml: internal crates use apps/<app>/crates/<seam>; see docs/RUST.md#placement-and-workspace-ownership`,
			);
		if (!internal) continue;
		internalIds.add(entry.id);
		const [, application, name, seam] = internal;
		const isSibling = (candidate) =>
			/^(apps\/[a-z\d-]+)\/crates\/[a-z\d-]+$/u.exec(candidate)?.[1] === application;
		const fail = (reason) => {
			throw new Error(
				`${root}/Cargo.toml: ${reason}; see docs/RUST.md#placement-and-workspace-ownership`,
			);
		};
		if (!byRoot.has(application)) {
			// A browser application is no Cargo member. It may own one wasm seam crate, which its
			// bundle loads and no Cargo package consumes; the checks below still hold for it.
			if (!isBrowserApplication(application)) fail(`missing owning application ${application}`);
			if ([...byRoot.keys()].some((other) => other !== root && isSibling(other)))
				fail(`browser application ${application} owns one wasm seam crate`);
			if (entry.targets.length !== 1 || entry.targets[0].crate_types.join() !== 'cdylib')
				fail('a wasm seam crate has one cdylib library target and no other target');
			if (!browserPackages.includes(entry.name))
				fail('a wasm seam crate is a browser member of scripts/run-rust-workspace.mjs');
		}
		if (entry.name !== `${name}-${seam}`) fail(`internal crate name must be ${name}-${seam}`);
		if (!Array.isArray(entry.publish) || entry.publish.length !== 0)
			fail('internal crates require publish = false');
		if (!resolved.has(entry.id)) fail('missing resolved dependency node');
		// Resolved IDs include Cargo patches and consumers outside the workspace.
		for (const [consumerId, dependencies] of resolved) {
			if (!dependencies.some((dependency) => dependency.pkg === entry.id)) continue;
			const consumer = byId.get(consumerId);
			if (!consumer) fail(`missing resolved consumer ${consumerId}`);
			const consumerRoot = relativeSource(dirname(consumer.manifest_path));
			if (
				byRoot.get(consumerRoot)?.id !== consumerId ||
				(consumerRoot !== application && !isSibling(consumerRoot))
			)
				fail(`internal crate cannot be consumed by ${consumerRoot}`);
		}
		for (const dependency of resolved.get(entry.id)) {
			const providerPackage = byId.get(dependency.pkg);
			if (!providerPackage) fail(`missing resolved dependency ${dependency.pkg}`);
			const provider = relativeSource(dirname(providerPackage.manifest_path));
			if (
				provider.startsWith('apps/') &&
				(!isSibling(provider) || byRoot.get(provider)?.id !== dependency.pkg)
			)
				fail(`internal crate cannot depend on application target ${provider}`);
		}
	}
	const complete = new Set();
	function visit(id, active) {
		if (active.has(id))
			throw new Error(
				`${relativeManifest(byId.get(id).manifest_path)}: cyclic application-internal dependency; see docs/RUST.md#placement-and-workspace-ownership`,
			);
		if (complete.has(id)) return;
		const next = new Set([...active, id]);
		for (const dependency of resolved.get(id))
			if (internalIds.has(dependency.pkg)) visit(dependency.pkg, next);
		complete.add(id);
	}
	for (const id of internalIds) visit(id, new Set());
}

// A pnpm application that bundles for the browser with Rsbuild, and no Cargo package.
function isBrowserApplication(application) {
	const manifest = resolve(repositoryRoot, application, 'package.json');
	if (!existsSync(manifest) || existsSync(resolve(repositoryRoot, application, 'Cargo.toml')))
		return false;
	const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(manifest, 'utf8'));
	return (
		Object.hasOwn(dependencies, '@rsbuild/core') || Object.hasOwn(devDependencies, '@rsbuild/core')
	);
}

function enforceDependencyPolicy(workspacePackages) {
	const rootDeclarations = dependencyDeclarations(
		readFileSync(join(repositoryRoot, 'Cargo.toml'), 'utf8'),
		true,
	);
	for (const declaration of rootDeclarations.values()) {
		if (!declaration.fields.has('path') && declaration.fields.get('default-features') !== 'false') {
			throw new Error(
				`Cargo.toml [workspace.dependencies] ${declaration.name} must declare default-features = false and list required features; see docs/RUST.md#manifests-dependencies-and-generated-state`,
			);
		}
	}
	const consumers = new Map();
	for (const entry of workspacePackages) {
		for (const dependency of entry.dependencies) {
			if (dependency.source === null) continue;
			const members = consumers.get(dependency.name) ?? new Set();
			members.add(entry.id);
			consumers.set(dependency.name, members);
		}
	}
	for (const entry of workspacePackages) {
		const declarations = dependencyDeclarations(readFileSync(entry.manifest_path, 'utf8'), false);
		for (const dependency of entry.dependencies) {
			if (dependency.source === null) continue;
			const kind = dependency.kind === null ? 'dependencies' : `${dependency.kind}-dependencies`;
			const name = dependency.rename ?? dependency.name;
			const location = `${relativeManifest(entry.manifest_path)} [${kind}] ${name}${dependency.target === null ? '' : ` (${dependency.target})`}`;
			const declaration = declarations.get(dependencyDeclarationKey(kind, dependency.target, name));
			if (declaration === undefined) {
				throw new Error(
					`Cannot locate ${location}; use a Cargo dependency table, dotted key, or inline table; see docs/RUST.md#manifests-dependencies-and-generated-state`,
				);
			}
			if (dependency.uses_default_features !== false) {
				throw new Error(
					`${location} must disable default features with default-features = false, directly or through workspace inheritance; see docs/RUST.md#manifests-dependencies-and-generated-state`,
				);
			}
			if (
				consumers.get(dependency.name).size > 1 &&
				declaration.fields.get('workspace') !== 'true'
			) {
				throw new Error(
					`${location} shares third-party package ${dependency.name} across workspace members; declare it in [workspace.dependencies] and inherit with workspace = true; see docs/RUST.md#manifests-dependencies-and-generated-state`,
				);
			}
		}
	}
}

function dependencyDeclarationKey(kind, target, name) {
	return JSON.stringify([kind, tomlPolicyTokens(target ?? '').join(''), name]);
}

function dependencyDeclarations(manifest, workspace) {
	const declarations = new Map();
	const tokens = tomlPolicyTokens(manifest);
	let index = 0;
	let table = [];
	const key = () => {
		const parts = [tomlPolicyKey(tokens[index++])];
		while (tokens[index] === '.') {
			index += 1;
			parts.push(tomlPolicyKey(tokens[index++]));
		}
		return parts;
	};
	const record = (path, fieldValue) => {
		let start = 1;
		let target = null;
		if (workspace) {
			if (path[0] !== 'workspace' || path[1] !== 'dependencies') return;
			start = 2;
		} else if (path[0] === 'target') {
			target = path[1];
			start = 3;
		}
		const kind = path[start - 1];
		if (!['dependencies', 'dev-dependencies', 'build-dependencies'].includes(kind)) return;
		const name = path[start];
		if (name === undefined) return;
		const identity = dependencyDeclarationKey(kind, target, name);
		const declaration = declarations.get(identity) ?? { name, fields: new Map() };
		if (path.length === start + 2) declaration.fields.set(path[start + 1], fieldValue);
		declarations.set(identity, declaration);
	};
	const value = (path) => {
		record(path, undefined);
		if (tokens[index] === '{') {
			index += 1;
			while (index < tokens.length && tokens[index] !== '}') {
				if (tokens[index] === '\n' || tokens[index] === ',') {
					index += 1;
					continue;
				}
				const child = key();
				index += 1;
				value([...path, ...child]);
			}
			index += 1;
			return;
		}
		const begin = index;
		let depth = 0;
		while (index < tokens.length) {
			const token = tokens[index];
			if (depth === 0 && ['\n', ',', '}'].includes(token)) break;
			if (token === '[' || token === '{') depth += 1;
			if (token === ']' || token === '}') depth -= 1;
			index += 1;
		}
		record(path, index === begin + 1 ? tokens[begin] : undefined);
	};
	// Cargo has already validated TOML. Retain declaration keys and policy flags rather
	// than inferring inheritance from metadata, which flattens workspace references.
	while (index < tokens.length) {
		if (tokens[index] === '\n') index += 1;
		else if (tokens[index] === '[') {
			index += 1;
			const arrayTable = tokens[index] === '[';
			if (arrayTable) index += 1;
			table = key();
			index += arrayTable ? 2 : 1;
		} else {
			const path = [...table, ...key()];
			index += 1;
			value(path);
		}
	}
	return declarations;
}

function tomlPolicyKey(token) {
	if (token.startsWith("'")) return token.slice(1, -1);
	if (!token.startsWith('"')) return token;
	const escapes = { b: '\b', t: '\t', n: '\n', f: '\f', r: '\r', e: '\u001b' };
	return token.slice(1, -1).replace(/\\(u[\da-f]{4}|U[\da-f]{8}|.)/giu, (_, escaped) => {
		if (escaped.startsWith('u') || escaped.startsWith('U'))
			return String.fromCodePoint(Number.parseInt(escaped.slice(1), 16));
		return escapes[escaped] ?? escaped;
	});
}

function tomlPolicyTokens(source) {
	const tokens = [];
	let index = 0;
	while (index < source.length) {
		const character = source[index];
		if (character === '#') {
			const end = source.indexOf('\n', index);
			index = end === -1 ? source.length : end;
		} else if (character === '\n') {
			tokens.push(character);
			index += 1;
		} else if (/\s/u.test(character)) index += 1;
		else if (character === '"' || character === "'") {
			const begin = index;
			const multiline = source.startsWith(character.repeat(3), index);
			index += multiline ? 3 : 1;
			while (index < source.length) {
				if (character === '"' && source[index] === '\\') index += 2;
				else if (source.startsWith(character.repeat(multiline ? 3 : 1), index)) {
					index += multiline ? 3 : 1;
					if (multiline) while (source[index] === character) index += 1;
					break;
				} else index += 1;
			}
			tokens.push(source.slice(begin, index));
		} else if ('[].{}=,'.includes(character)) {
			tokens.push(character);
			index += 1;
		} else {
			const begin = index++;
			while (index < source.length && !/[\s#'"[\].{}=,]/u.test(source[index])) index += 1;
			tokens.push(source.slice(begin, index));
		}
	}
	return tokens;
}

function enforceAuthoredUnsafePolicy(workspacePackages) {
	assertTomlEntries(
		readFileSync(resolve(repositoryRoot, 'Cargo.toml'), 'utf8'),
		'workspace.lints.rust',
		['unsafe_code = "forbid"'],
		'root workspace Rust lint policy',
	);
	assertTomlEntries(
		readFileSync(resolve(repositoryRoot, 'Cargo.toml'), 'utf8'),
		'workspace.lints.clippy',
		['all = { level = "deny", priority = -1 }', 'wildcard_imports = "deny"'],
		'root workspace Clippy policy',
	);

	for (const boundary of unsafeBoundaries) {
		const canonicalManifest = resolve(repositoryRoot, boundary.manifest);
		const canonicalExists = existsSync(canonicalManifest);
		const namedExceptions = workspacePackages.filter((entry) => entry.name === boundary.name);
		const pathExceptions = workspacePackages.filter((entry) =>
			samePath(entry.manifest_path, canonicalManifest),
		);
		if (
			namedExceptions.length > 1 ||
			pathExceptions.length > 1 ||
			(namedExceptions.length === 1 &&
				!samePath(namedExceptions[0].manifest_path, canonicalManifest)) ||
			(pathExceptions.length === 1 && pathExceptions[0].name !== boundary.name) ||
			(canonicalExists && (namedExceptions.length !== 1 || pathExceptions.length !== 1))
		) {
			throw new Error(
				`The unsafe-code exception for ${boundary.name} requires its exact package at ${boundary.manifest}`,
			);
		}
	}

	for (const entry of workspacePackages) {
		const boundaries = unsafeBoundaries.filter(
			(candidate) =>
				entry.name === candidate.name &&
				samePath(entry.manifest_path, resolve(repositoryRoot, candidate.manifest)),
		);
		if (boundaries.length > 0) {
			enforcePrivateUnsafeBoundaries(entry, boundaries);
			continue;
		}
		const manifest = readFileSync(entry.manifest_path, 'utf8');
		assertTomlEntries(
			manifest,
			'lints',
			['workspace = true'],
			`${relativeManifest(entry.manifest_path)} workspace lint inheritance`,
		);
		for (const source of rustSourceFiles(dirname(entry.manifest_path))) {
			const text = readFileSync(source, 'utf8');
			const escapes = unsafeEscapeAttributes(text);
			if (escapes.length > 0) {
				throw new Error(
					`${relativeSource(source)} cannot weaken the workspace forbid for unsafe_code`,
				);
			}
			if (authoredUnsafePattern().test(rustPolicySource(text))) {
				throw new Error(
					`${relativeSource(source)} contains authored unsafe Rust outside the accepted private operating-system boundaries; see docs/RUST.md#lint-policy-and-enforcement`,
				);
			}
		}
	}
}

function enforcePrivateUnsafeBoundaries(entry, boundaries) {
	const [{ manifest: manifestPath, crateRoot: crateRootFile }] = boundaries;
	if (boundaries.some((boundary) => boundary.crateRoot !== crateRootFile)) {
		throw new Error(`${manifestPath} unsafe boundaries must share one crate root`);
	}
	const manifest = readFileSync(entry.manifest_path, 'utf8');
	assertTomlEntries(
		manifest,
		'lints.rust',
		['unsafe_code = "deny"'],
		`${manifestPath} Rust lint policy`,
	);
	assertTomlEntries(
		manifest,
		'lints.clippy',
		['all = { level = "deny", priority = -1 }', 'wildcard_imports = "deny"'],
		`${manifestPath} mirrored Clippy policy`,
	);
	if (tomlEntries(manifest, 'lints').length > 0) {
		throw new Error(`${manifestPath} must not inherit the workspace unsafe forbid`);
	}

	const crateRootPath = resolve(repositoryRoot, crateRootFile);
	if (!existsSync(crateRootPath))
		throw new Error(`Missing canonical unsafe-boundary file: ${relativeSource(crateRootPath)}`);
	const crateRoot = readFileSync(crateRootPath, 'utf8');
	const crateRootPolicy = rustPolicySource(crateRoot);
	if (!/#!\[\s*deny\s*\(\s*unsafe_code\s*\)\s*\]/u.test(crateRootPolicy)) {
		throw new Error(`${crateRootFile} must keep crate-wide deny(unsafe_code)`);
	}
	// Each admitted module keeps its own canonical declaration; its cfg names the one platform
	// whose operating-system boundary it adapts.
	const declarationShapes = [
		...crateRootPolicy.matchAll(
			/^[\t ]*#\[\s*cfg\s*\([^\]\r\n]*\)\s*\][\t ]*\r?\n[\t ]*#\[\s*allow\s*\(\s*unsafe_code\s*,\s*reason\s*=\s*\)\s*\][\t ]*\r?\n[\t ]*mod[\t ]+([a-z_][a-z\d_]*)[\t ]*;[\t ]*$/gmu,
		),
	];
	for (const boundary of boundaries) {
		enforcePrivateUnsafeModule(boundary, crateRoot, declarationShapes);
	}

	const systemPaths = boundaries.map((boundary) => resolve(repositoryRoot, boundary.system));
	const sources = rustSourceFiles(dirname(entry.manifest_path));
	const escapes = sources.flatMap((source) =>
		unsafeEscapeAttributes(readFileSync(source, 'utf8')).map(() => source),
	);
	if (
		escapes.length !== boundaries.length ||
		escapes.some((source) => !samePath(source, crateRootPath))
	) {
		throw new Error(`Only ${crateRootFile} may contain the canonical unsafe_code allow`);
	}
	for (const source of sources) {
		if (systemPaths.some((systemPath) => samePath(source, systemPath))) continue;
		const text = readFileSync(source, 'utf8');
		if (authoredUnsafePattern().test(rustPolicySource(text))) {
			throw new Error(
				`${relativeSource(source)} contains unsafe Rust outside ${boundaries.map((boundary) => boundary.system).join(' or ')}`,
			);
		}
	}
}

function enforcePrivateUnsafeModule(boundary, crateRoot, declarationShapes) {
	const systemPath = resolve(repositoryRoot, boundary.system);
	const testsPath = resolve(repositoryRoot, boundary.systemTests);
	for (const path of [systemPath, testsPath]) {
		if (!existsSync(path))
			throw new Error(`Missing canonical unsafe-boundary file: ${relativeSource(path)}`);
	}
	const canonicalDeclaration = `#[cfg(${boundary.cfg})]
#[allow(
    unsafe_code,
    reason = "${boundary.reason}"
)]
mod ${boundary.module};`;
	const declared = declarationShapes.find((shape) => shape[1] === boundary.module);
	const activeDeclaration =
		declared === undefined
			? undefined
			: crateRoot.slice(declared.index, declared.index + declared[0].length);
	if (
		activeDeclaration === undefined ||
		normalizedWhitespace(activeDeclaration) !== normalizedWhitespace(canonicalDeclaration)
	) {
		throw new Error(
			`${boundary.crateRoot} must keep the reasoned unsafe_code allow on private mod ${boundary.module}`,
		);
	}
	const system = readFileSync(systemPath, 'utf8');
	const systemPolicy = rustPolicySource(system);
	const safeTestDeclaration = `#[cfg(test)]
#[deny(unsafe_code)]
mod tests;`;
	const safeTestDeclarationShape =
		/^[\t ]*#\[\s*cfg\s*\(\s*test\s*\)\s*\][\t ]*\r?\n[\t ]*#\[\s*deny\s*\(\s*unsafe_code\s*\)\s*\][\t ]*\r?\n[\t ]*mod[\t ]+tests[\t ]*;[\t ]*$/mu.exec(
			systemPolicy,
		);
	const activeTestDeclaration =
		safeTestDeclarationShape === null
			? undefined
			: system.slice(
					safeTestDeclarationShape.index,
					safeTestDeclarationShape.index + safeTestDeclarationShape[0].length,
				);
	if (
		activeTestDeclaration === undefined ||
		normalizedWhitespace(activeTestDeclaration) !== normalizedWhitespace(safeTestDeclaration)
	) {
		throw new Error(`${boundary.system} must attach its adjacent tests with deny(unsafe_code)`);
	}
	const systemDirectory = dirname(testsPath);
	const unexpectedSystemChildren = readdirSync(systemDirectory, { withFileTypes: true })
		.filter((child) => !(child.isFile() && child.name === 'tests.rs'))
		.map((child) => `${boundary.system.replace(/\.rs$/u, '')}/${child.name}`);
	if (unexpectedSystemChildren.length > 0) {
		throw new Error(
			`Only the denied safe test child may live below ${boundary.system.replace(/\.rs$/u, '')}:\n${unexpectedSystemChildren.join('\n')}`,
		);
	}
}

function assertTomlEntries(manifest, section, expected, label) {
	const actual = tomlEntries(manifest, section);
	if (actual.length !== expected.length || actual.some((line, index) => line !== expected[index])) {
		throw new Error(`${label} must be exactly:\n${expected.join('\n')}`);
	}
}

function tomlEntries(manifest, section) {
	const escaped = section.replaceAll('.', '\\.');
	const match = new RegExp(`^\\[${escaped}\\]\\s*$`, 'mu').exec(manifest);
	if (match === null) return [];
	const rest = manifest.slice(match.index + match[0].length);
	const nextSection = /^\s*\[/mu.exec(rest);
	const body = nextSection === null ? rest : rest.slice(0, nextSection.index);
	// Full-line and trailing comments are not entries.
	return body
		.split(/\r?\n/u)
		.map((line) => line.replace(/(?:^|\s+)#.*$/u, '').trim())
		.filter((line) => line.length > 0);
}

function rustSourceFiles(directory) {
	if (!existsSync(directory)) return [];
	return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name === 'target' || entry.name === '.git') return [];
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return rustSourceFiles(path);
		return entry.isFile() && entry.name.endsWith('.rs') ? [path] : [];
	});
}

function unsafeEscapeAttributes(source) {
	const policy = rustPolicySource(source);
	return [
		...policy.matchAll(
			/#\s*!?\s*\[(?=[^\]]*\b(?:allow|expect)\s*\()(?=[^\]]*\bunsafe_code\b)[^\]]*\]/gu,
		),
	];
}

function authoredUnsafePattern() {
	return /#\s*!?\s*\[\s*unsafe\s*\(|\bunsafe\s+(?:(?:async|const)\s+)*(?:extern|fn|impl|trait)\b|\bunsafe\s*\{/u;
}

function normalizedWhitespace(source) {
	return source.replace(/\s+/gu, ' ').trim();
}

function rustPolicySource(source) {
	const policy = source.split('');
	const mask = (start, end) => {
		for (let offset = start; offset < end; offset += 1) {
			if (policy[offset] !== '\n' && policy[offset] !== '\r') policy[offset] = ' ';
		}
	};
	let index = 0;
	while (index < source.length) {
		if (source.startsWith('//', index)) {
			const end = source.indexOf('\n', index + 2);
			const next = end === -1 ? source.length : end;
			mask(index, next);
			index = next;
			continue;
		}
		if (source.startsWith('/*', index)) {
			let depth = 1;
			let end = index + 2;
			while (end < source.length && depth > 0) {
				if (source.startsWith('/*', end)) {
					depth += 1;
					end += 2;
				} else if (source.startsWith('*/', end)) {
					depth -= 1;
					end += 2;
				} else end += 1;
			}
			mask(index, end);
			index = end;
			continue;
		}
		const rawString = /^(?:b|c)?r(#{0,255})"/u.exec(source.slice(index));
		if (rawString !== null) {
			const delimiter = `"${rawString[1]}`;
			const contentStart = index + rawString[0].length;
			const closing = source.indexOf(delimiter, contentStart);
			const end = closing === -1 ? source.length : closing + delimiter.length;
			mask(index, end);
			index = end;
			continue;
		}
		if (source[index] === '"') {
			let end = index + 1;
			while (end < source.length) {
				if (source[end] === '\\') end += 2;
				else if (source[end++] === '"') break;
			}
			mask(index, Math.min(end, source.length));
			index = end;
			continue;
		}
		const character = /^(?:b)?'(?:\\.|[^\\'\r\n])'/u.exec(source.slice(index));
		if (character !== null) {
			mask(index, index + character[0].length);
			index += character[0].length;
			continue;
		}
		index += 1;
	}
	return policy.join('');
}

function samePath(left, right) {
	const normalizedLeft = resolve(left).replaceAll('\\', '/');
	const normalizedRight = resolve(right).replaceAll('\\', '/');
	return process.platform === 'win32'
		? normalizedLeft.toLowerCase() === normalizedRight.toLowerCase()
		: normalizedLeft === normalizedRight;
}

function relativeSource(path) {
	return relative(repositoryRoot, path).replaceAll('\\', '/');
}

function relativeManifest(path) {
	return relativeSource(path);
}
