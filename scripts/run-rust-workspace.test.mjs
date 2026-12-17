import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { heavyClientTests, longCommandTests, testParts } from './rust-test-parts.mjs';
import { readCargoVerificationGraph, selectVerificationScope } from './verification-scope.mjs';

const repositoryRoot = new URL('../', import.meta.url);
const windowsBoundaries = [
	{
		name: 'orchbee-windows-console-host',
		directory: 'crates/windows-console-host',
		crateRoot: 'src/lib.rs',
		module: 'sys',
		reason: 'reviewed Win32 calls and tagged INPUT_RECORD union reads are isolated here',
	},
	{
		name: 'orchbee-local-ipc',
		directory: 'crates/local-ipc',
		crateRoot: 'src/lib.rs',
		module: 'windows_native',
		reason: 'reviewed Win32 name queries, pipe counters, read watches and waits are isolated here',
	},
	{
		name: 'orchbee-files',
		directory: 'apps/orchbee-files',
		crateRoot: 'src/main.rs',
		module: 'recycle_bin_native',
		reason: 'reviewed COM apartment, shell item and IFileOperation calls are isolated here',
	},
];
const validLibrary = `/// Returns the fixture value.
/// \`\`\`
/// assert_eq!(runner_fixture::value(), 7);
/// \`\`\`
pub fn value() -> u8 { 7 }
#[cfg(test)]
mod tests;
`;

function run(root, command, args) {
	const result = spawnSync(command, args, {
		cwd: root,
		env: {
			...process.env,
			CARGO_NET_OFFLINE: 'true',
			CARGO_TARGET_DIR: join(root, 'target'),
		},
		encoding: 'utf8',
		timeout: 60_000,
	});
	assert.ifError(result.error);
	return { ...result, output: `${result.stdout}${result.stderr}` };
}

function withFixture(inspect) {
	const root = mkdtempSync(join(tmpdir(), 'orchbee-rust-runner-test-'));
	try {
		for (const directory of ['scripts', 'fixture/src', 'fixture/tests']) {
			mkdirSync(join(root, directory), { recursive: true });
		}
		for (const file of [
			'scripts/run-rust-workspace.mjs',
			'scripts/rust-test-parts.mjs',
			'scripts/check-output.mjs',
			'rust-toolchain.toml',
		]) {
			copyFileSync(new URL(file, repositoryRoot), join(root, file));
		}
		// Exercise the actual workspace lint policy, with an isolated dependency-free member.
		// Cargo resolves local patch manifests even when this member does not consume them.
		cpSync(
			new URL('third-party/process-wrap', repositoryRoot),
			join(root, 'third-party/process-wrap'),
			{ recursive: true },
		);
		const manifest = readFileSync(new URL('Cargo.toml', repositoryRoot), 'utf8').replace(
			/^members = \[[\s\S]*?^\]/mu,
			'members = ["fixture"]',
		);
		writeFileSync(join(root, 'Cargo.toml'), manifest);
		writeFileSync(
			join(root, 'fixture/Cargo.toml'),
			`[package]
name = "runner-fixture"
version = "0.0.0"
edition.workspace = true
rust-version.workspace = true
publish = false
[lints]
workspace = true
`,
		);
		writeFileSync(join(root, 'fixture/src/lib.rs'), validLibrary);
		writeFileSync(
			join(root, 'fixture/src/tests.rs'),
			'#[test] fn unit_contract() { assert_eq!(super::value(), 7); }\n',
		);
		writeFileSync(
			join(root, 'fixture/tests/contract.rs'),
			'#[test] fn integration_contract() { assert_eq!(runner_fixture::value(), 7); }\n',
		);
		const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
		assert.equal(lock.status, 0, lock.output);
		inspect(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

function runTask(root, task) {
	return run(root, process.execPath, ['scripts/run-rust-workspace.mjs', task, '--verbose']);
}

function admitDependencyFixture(root) {
	const manifest = join(root, 'Cargo.toml');
	writeFileSync(
		manifest,
		readFileSync(manifest, 'utf8')
			.replace('members = ["fixture"]', 'members = ["fixture", "peer"]')
			.replace(
				'exclude = ["third-party/process-wrap"]',
				'exclude = ["third-party/process-wrap", "vendor/runner-shared"]',
			)
			.replace(
				'[patch.crates-io]',
				'[patch.crates-io]\nrunner-shared = { path = "vendor/runner-shared" }',
			)
			.replace(
				'[workspace.dependencies]',
				'[workspace.dependencies]\nrunner-shared = { version = "1.0.0", default-features = false }',
			),
	);
	for (const directory of ['peer/src', 'vendor/runner-shared/src'])
		mkdirSync(join(root, directory), { recursive: true });
	writeFileSync(
		join(root, 'vendor/runner-shared/Cargo.toml'),
		'[package]\nname = "runner-shared"\nversion = "1.0.0"\nedition = "2024"\n[features]\ndefault = []\nextra = []\n',
	);
	writeFileSync(join(root, 'vendor/runner-shared/src/lib.rs'), 'pub fn shared() {}\n');
	writeFileSync(join(root, 'peer/src/lib.rs'), 'pub fn peer() {}\n');
	writeFileSync(
		join(root, 'peer/Cargo.toml'),
		`[package]
name = "runner-peer"
version = "0.0.0"
edition.workspace = true
rust-version.workspace = true
[lints]
workspace = true
[dependencies]
runner-shared.workspace = true
`,
	);
	const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
	assert.equal(lock.status, 0, lock.output);
}

function lintDependencyFixture(root) {
	// Each case authors a different graph; prepare its lock before the runner
	// exercises the same --locked boundary as the repository gate.
	const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
	assert.equal(lock.status, 0, lock.output);
	return runTask(root, 'lint');
}

test('application-internal Cargo boundaries allow their owner and siblings but reject foreign consumers and publishing', () => {
	withFixture((root) => {
		const rootManifest = join(root, 'Cargo.toml');
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "apps/demo", "apps/*/crates/*"]',
			),
		);
		const manifest = (name, dependencies = '') =>
			`[package]\nname = "${name}"\nversion = "0.0.0"\nedition.workspace = true\nrust-version.workspace = true\npublish = false\n[lints]\nworkspace = true\n${dependencies}`;
		for (const [directory, name, source, dependencies] of [
			[
				'apps/demo',
				'demo',
				'pub fn value() -> u8 { demo_view::value() }',
				'[dependencies]\ndemo-view = { path = "crates/view" }\n',
			],
			[
				'apps/demo/crates/view',
				'demo-view',
				'pub fn value() -> u8 { demo_io::value() }',
				'[dependencies]\ndemo-io = { path = "../io" }\n',
			],
			['apps/demo/crates/io', 'demo-io', 'pub fn value() -> u8 { 1 }', ''],
		]) {
			mkdirSync(join(root, directory, 'src'), { recursive: true });
			writeFileSync(join(root, directory, 'Cargo.toml'), manifest(name, dependencies));
			writeFileSync(join(root, directory, 'src/lib.rs'), source + '\n');
		}
		const admitted = lintDependencyFixture(root);
		assert.equal(admitted.status, 0, admitted.output);
		const privateManifest = join(root, 'apps/demo/crates/io/Cargo.toml');
		writeFileSync(privateManifest, manifest('demo-io').replace('publish = false\n', ''));
		const publishable = lintDependencyFixture(root);
		assert.notEqual(publishable.status, 0);
		assert.match(publishable.output, /internal crates require publish = false/u);
		writeFileSync(privateManifest, manifest('misnamed'));
		const sibling = join(root, 'apps/demo/crates/view/Cargo.toml');
		const siblingManifest = readFileSync(sibling, 'utf8');
		writeFileSync(
			sibling,
			siblingManifest.replace('demo-io = { path', 'demo-io = { package = "misnamed", path'),
		);
		const misnamed = lintDependencyFixture(root);
		assert.notEqual(misnamed.status, 0);
		assert.match(misnamed.output, /internal crate name must be demo-io/u);
		writeFileSync(privateManifest, manifest('demo-io'));
		writeFileSync(sibling, siblingManifest);
		const outsider = join(root, 'fixture/Cargo.toml');
		const outsiderManifest = readFileSync(outsider, 'utf8');
		writeFileSync(
			outsider,
			outsiderManifest + '\n[dependencies]\ndemo-io = { path = "../apps/demo/crates/io" }\n',
		);
		const foreign = lintDependencyFixture(root);
		assert.notEqual(foreign.status, 0);
		assert.match(foreign.output, /internal crate cannot be consumed by fixture/u);
		writeFileSync(outsider, outsiderManifest);
		writeFileSync(
			privateManifest,
			manifest('demo-io', '[dev-dependencies]\ndemo-view = { path = "../view" }\n'),
		);
		const cyclic = lintDependencyFixture(root);
		assert.notEqual(cyclic.status, 0);
		assert.match(cyclic.output, /cyclic application-internal dependency/u);
		writeFileSync(privateManifest, manifest('demo-io'));
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8').replace(
				'[patch.crates-io]',
				'[patch.crates-io]\ndemo-io = { path = "apps/demo/crates/io" }',
			),
		);
		writeFileSync(
			sibling,
			siblingManifest.replace(
				'demo-io = { path = "../io" }',
				'demo-io = { version = "0.0.0", default-features = false }',
			),
		);
		const patchedOwner = lintDependencyFixture(root);
		assert.equal(patchedOwner.status, 0, patchedOwner.output);
		const patchedGraph = readCargoVerificationGraph(root).filter((entry) =>
			entry.root.startsWith('apps/'),
		);
		const selected = selectVerificationScope(patchedGraph, ['apps/demo/crates/io/src/lib.rs']);
		assert.equal(selected.all, false, selected.reasons.join('\n'));
		assert.deepEqual(selected.cargo, ['demo', 'demo-io', 'demo-view']);
		writeFileSync(
			outsider,
			outsiderManifest +
				'\n[dependencies]\ndemo-io = { version = "0.0.0", default-features = false }\n',
		);
		const patchedForeign = lintDependencyFixture(root);
		assert.notEqual(patchedForeign.status, 0);
		assert.match(patchedForeign.output, /internal crate cannot be consumed by fixture/u);
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8')
				.replace(
					'exclude = ["third-party/process-wrap"]',
					'exclude = ["third-party/process-wrap", "vendor/carrier"]',
				)
				.replace(
					'[patch.crates-io]',
					'[patch.crates-io]\nrunner-carrier = { path = "vendor/carrier" }',
				),
		);
		mkdirSync(join(root, 'vendor/carrier/src'), { recursive: true });
		writeFileSync(
			join(root, 'vendor/carrier/Cargo.toml'),
			'[package]\nname = "runner-carrier"\nversion = "0.0.0"\nedition = "2024"\n[dependencies]\ndemo-io = { version = "0.0.0", default-features = false }\n',
		);
		writeFileSync(
			join(root, 'vendor/carrier/src/lib.rs'),
			'pub fn value() -> u8 { demo_io::value() }\n',
		);
		writeFileSync(
			outsider,
			outsiderManifest +
				'\n[dependencies]\nrunner-carrier = { version = "0.0.0", default-features = false }\n',
		);
		const nonmember = lintDependencyFixture(root);
		assert.notEqual(nonmember.status, 0);
		assert.match(nonmember.output, /internal crate cannot be consumed by vendor\/carrier/u);
		assert.ok(
			readCargoVerificationGraph(root)
				.find((entry) => entry.root === 'fixture')
				.dependencies.includes('apps/demo/crates/io'),
		);
	});
});

test('a browser application owns one wasm seam crate: a cdylib browser member', () => {
	withFixture((root) => {
		const rootManifest = join(root, 'Cargo.toml');
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "apps/*/crates/*"]',
			),
		);
		const seam = (application, name, crate) => {
			const directory = join(root, application, 'crates', crate);
			mkdirSync(join(directory, 'src'), { recursive: true });
			writeFileSync(
				join(directory, 'Cargo.toml'),
				`[package]
name = "${name}"
version = "0.0.0"
edition.workspace = true
rust-version.workspace = true
publish = false
[lib]
crate-type = ["cdylib"]
[lints]
workspace = true
`,
			);
			writeFileSync(join(directory, 'src/lib.rs'), 'pub fn value() -> u8 { 1 }\n');
			return directory;
		};
		const application = (directory, dependencies) =>
			writeFileSync(
				join(root, directory, 'package.json'),
				JSON.stringify({ name: `@fixture/${directory}`, private: true, ...dependencies }),
			);
		const tui = seam('apps/web', 'web-tui', 'tui');
		application('apps/web', { devDependencies: { '@rsbuild/core': '1.0.0' } });
		const admitted = lintDependencyFixture(root);
		assert.equal(admitted.status, 0, admitted.output);
		// Empty on every other target, the seam crate is checked by the browser-target pass.
		assert.ok(existsSync(join(root, 'target', 'wasm32-unknown-unknown', 'debug')));

		const manifest = readFileSync(join(tui, 'Cargo.toml'), 'utf8');
		writeFileSync(join(tui, 'Cargo.toml'), manifest.replace('["cdylib"]', '["cdylib", "rlib"]'));
		const linkable = lintDependencyFixture(root);
		assert.notEqual(linkable.status, 0);
		assert.match(linkable.output, /a wasm seam crate has one cdylib library target/u);
		writeFileSync(join(tui, 'Cargo.toml'), manifest);

		const view = seam('apps/web', 'web-view', 'view');
		const second = lintDependencyFixture(root);
		assert.notEqual(second.status, 0);
		assert.match(second.output, /browser application apps\/web owns one wasm seam crate/u);
		rmSync(view, { recursive: true });

		seam('apps/site', 'site-view', 'view');
		application('apps/site', { dependencies: { '@rsbuild/core': '1.0.0' } });
		const unlisted = lintDependencyFixture(root);
		assert.notEqual(unlisted.status, 0);
		assert.match(unlisted.output, /a wasm seam crate is a browser member/u);
		application('apps/site', {});
		const unowned = lintDependencyFixture(root);
		assert.notEqual(unowned.status, 0);
		assert.match(unowned.output, /missing owning application apps\/site/u);
	});
});

for (const [scope, declaration, inherited] of [
	[
		'normal',
		'[dependencies]\nalias = { package = "runner-shared", version = "1.0.0", default-features = false } # workspace = true',
		'[dependencies]\n"runner-shared" = { workspace = true, features = ["extra"] }',
	],
	[
		'development',
		'["dev-dependencies".alias]\npackage = "runner-shared"\nversion = "1.0.0"\ndefault-features = false',
		'[dev-dependencies.runner-shared]\nworkspace = true',
	],
	[
		'build',
		'[build-dependencies]\nalias.package = "runner-shared"\nalias.version = "1.0.0"\nalias.default-features = false',
		'[build-dependencies]\nrunner-shared.workspace = true',
	],
	[
		'inactive target',
		`[target.'cfg(target_os="none")'.dependencies]\nalias = { package = "runner-shared", version = "1.0.0", default-features = false }`,
		`[target.'cfg(target_os="none")'.dependencies]\nrunner-shared.workspace = true`,
	],
]) {
	test(`the Rust lint gate requires workspace inheritance for a shared ${scope} dependency`, () => {
		withFixture((root) => {
			admitDependencyFixture(root);
			const manifest = join(root, 'fixture/Cargo.toml');
			const source = `${readFileSync(manifest, 'utf8')}
[package.metadata.policy]
example = '''
[dependencies]
alias.workspace = true
'''
`;
			writeFileSync(manifest, `${source}\n${declaration}\n`);
			const rejected = lintDependencyFixture(root);
			assert.notEqual(rejected.status, 0, rejected.output);
			assert.match(rejected.output, /fixture\/Cargo\.toml.*alias/u);
			assert.match(rejected.output, /inherit with workspace = true/u);
			assert.match(rejected.output, /docs\/RUST\.md#manifests-dependencies-and-generated-state/u);
			writeFileSync(manifest, `${source}\n${inherited}\n`);
			const accepted = lintDependencyFixture(root);
			assert.equal(accepted.status, 0, accepted.output);
		});
	});
}

test('the Rust lint gate rejects enabled defaults in root and member dependency declarations', () => {
	withFixture((root) => {
		admitDependencyFixture(root);
		const rootManifest = join(root, 'Cargo.toml');
		const source = readFileSync(rootManifest, 'utf8');
		for (const defaults of ['', ', default-features = true']) {
			writeFileSync(
				rootManifest,
				source.replace(
					'runner-shared = { version = "1.0.0", default-features = false }',
					`runner-shared = { version = "1.0.0"${defaults} }`,
				),
			);
			const rejected = lintDependencyFixture(root);
			assert.notEqual(rejected.status, 0, rejected.output);
			assert.match(rejected.output, /Cargo\.toml \[workspace\.dependencies\] runner-shared/u);
			assert.match(rejected.output, /default-features = false/u);
		}
		writeFileSync(rootManifest, source);
		const memberManifest = join(root, 'fixture/Cargo.toml');
		const member = readFileSync(memberManifest, 'utf8');
		for (const declaration of [
			'runner-shared = { workspace = true, default-features = true }',
			'runner-shared = "1.0.0"',
		]) {
			writeFileSync(memberManifest, `${member}\n[dependencies]\n${declaration}\n`);
			const rejected = lintDependencyFixture(root);
			assert.notEqual(rejected.status, 0, rejected.output);
			assert.match(rejected.output, /fixture\/Cargo\.toml.*must disable default features/u);
		}
		writeFileSync(
			memberManifest,
			`${member}\n[dependencies]\nrunner-shared.workspace = true\nrunner-peer = { path = "../peer" }\n`,
		);
		const accepted = lintDependencyFixture(root);
		assert.equal(accepted.status, 0, accepted.output);
	});
});

test('the Rust lint gate counts distinct consumers and checks unused workspace defaults', () => {
	withFixture((root) => {
		admitDependencyFixture(root);
		const peer = join(root, 'peer/Cargo.toml');
		writeFileSync(peer, readFileSync(peer, 'utf8').replace('runner-shared.workspace = true', ''));
		const member = join(root, 'fixture/Cargo.toml');
		writeFileSync(
			member,
			`${readFileSync(member, 'utf8')}
[dependencies]
runner-shared = { version = "1.0.0", default-features = false }
[dev-dependencies]
runner-shared = { version = "1.0.0", default-features = false }
`,
		);
		const accepted = lintDependencyFixture(root);
		assert.equal(accepted.status, 0, accepted.output);
		const manifest = join(root, 'Cargo.toml');
		writeFileSync(
			manifest,
			readFileSync(manifest, 'utf8').replace(
				'[workspace.dependencies]',
				'[workspace.dependencies]\nunused = "1.0.0"',
			),
		);
		const rejected = lintDependencyFixture(root);
		assert.notEqual(rejected.status, 0, rejected.output);
		assert.match(
			rejected.output,
			/\[workspace\.dependencies\] unused must declare default-features = false/u,
		);
	});
});

function admitWindowsException(root, boundary) {
	admitUnsafeBoundaries(root, {
		...boundary,
		modules: [{ module: boundary.module, cfg: 'windows', reason: boundary.reason }],
	});
}

function admitUnsafeBoundaries(root, { name, directory, crateRoot = 'src/lib.rs', modules }) {
	const rootManifest = join(root, 'Cargo.toml');
	writeFileSync(
		rootManifest,
		readFileSync(rootManifest, 'utf8').replace('members = [', `members = ["${directory}", `),
	);
	mkdirSync(join(root, directory, 'src'), { recursive: true });
	writeFileSync(
		join(root, directory, 'Cargo.toml'),
		`[package]
name = "${name}"
version = "0.0.0"
edition.workspace = true
rust-version.workspace = true
publish = false

[lints.rust]
unsafe_code = "deny"

[lints.clippy]
all = { level = "deny", priority = -1 }
wildcard_imports = "deny"
`,
	);
	const declarations = modules.map(
		({ module, cfg, reason }) => `#[cfg(${cfg})]
#[allow(
    unsafe_code,
    reason = "${reason}"
)]
mod ${module};

#[cfg(${cfg})]
pub fn copied_by_${module}(value: &u8) -> u8 { ${module}::copy_byte(value) }
`,
	);
	// An application's root uses each boundary from main, so no item is dead code.
	const entry =
		crateRoot === 'src/main.rs'
			? `fn main() {
${modules.map(({ module, cfg }) => `    #[cfg(${cfg})]\n    assert_eq!(copied_by_${module}(&7), 7);\n`).join('')}}
`
			: `pub fn copied(value: &u8) -> u8 { *value }
`;
	writeFileSync(
		join(root, directory, crateRoot),
		`#![deny(unsafe_code)]

${declarations.join('\n')}
${entry}`,
	);
	for (const { module } of modules) {
		mkdirSync(join(root, directory, 'src', module), { recursive: true });
		writeFileSync(
			join(root, directory, `src/${module}.rs`),
			`pub(super) fn copy_byte(value: &u8) -> u8 { unsafe { std::ptr::read(value) } }

#[cfg(test)]
#[deny(unsafe_code)]
mod tests;
`,
		);
		writeFileSync(
			join(root, directory, 'src', module, 'tests.rs'),
			`//! Safe boundary fixture.

#[test]
fn copies_a_byte() { assert_eq!(super::copy_byte(&7), 7); }
`,
		);
	}
	const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
	assert.equal(lock.status, 0, lock.output);
}

test('the Rust gate runs unit, integration, and documentation behavior', () => {
	withFixture((root) => {
		const result = runTask(root, 'test');
		assert.equal(result.status, 0, result.output);
		assert.match(result.output, /test tests::unit_contract \.\.\. ok/u);
		assert.match(result.output, /test integration_contract \.\.\. ok/u);
		assert.match(result.output, /Doc-tests runner_fixture/u);
		assert.match(result.output, /lib\.rs - value.*ok/u);
	});
});

for (const [name, file, source] of [
	['unit', 'src/tests.rs', '#[test] fn unit_contract() { panic!("unit boundary failed"); }\n'],
	[
		'integration',
		'tests/contract.rs',
		'#[test] fn integration_contract() { panic!("integration boundary failed"); }\n',
	],
	[
		'documentation',
		'src/lib.rs',
		validLibrary.replace(
			'assert_eq!(runner_fixture::value(), 7);',
			'panic!("documentation boundary failed");',
		),
	],
]) {
	test(`a failing ${name} test fails the Rust gate`, () => {
		withFixture((root) => {
			writeFileSync(join(root, 'fixture', file), source);
			const result = runTask(root, 'test');
			assert.equal(result.status, 101, result.output);
			assert.ok(result.output.includes(`${name} boundary failed`), result.output);
		});
	});
}

test('a local allow cannot bypass the inherited authored unsafe-code policy', () => {
	withFixture((root) => {
		writeFileSync(
			join(root, 'fixture/src/lib.rs'),
			`${validLibrary}
#[allow(unsafe_code)]
pub fn copy_byte(value: &u8) -> u8 { unsafe { std::ptr::read(value) } }
`,
		);
		const result = runTask(root, 'lint');
		assert.notEqual(result.status, 0, result.output);
		assert.match(result.output, /forbid/u);
		assert.match(result.output, /unsafe_code/u);
	});
});

test('cfg-disabled authored unsafe Rust cannot hide in an ordinary workspace member', () => {
	withFixture((root) => {
		writeFileSync(
			join(root, 'fixture/src/lib.rs'),
			`${validLibrary}
#[cfg(target_os = "none")]
pub fn copy_byte(value: &u8) -> u8 { unsafe { std::ptr::read(value) } }
`,
		);
		const result = runTask(root, 'lint');
		assert.notEqual(result.status, 0, result.output);
		assert.match(result.output, /authored unsafe Rust/u);
		assert.match(result.output, /outside the accepted private operating-system boundaries/u);
	});
});

test('unsafe-like text in comments and raw strings does not invent authored Rust', () => {
	withFixture((root) => {
		writeFileSync(
			join(root, 'fixture/src/lib.rs'),
			`${validLibrary}
// #[allow(unsafe_code)] unsafe { hidden(); }
pub const POLICY_TEXT: &str = r##"#[cfg_attr(windows, allow(unsafe_code))] unsafe { hidden(); }"##;
`,
		);
		const result = runTask(root, 'lint');
		assert.equal(result.status, 0, result.output);
	});
});

test('the Rust lint gate admits the canonical private Win32 unsafe boundaries of libraries and an application together', () => {
	withFixture((root) => {
		for (const boundary of windowsBoundaries) admitWindowsException(root, boundary);
		const result = runTask(root, 'lint');
		assert.equal(result.status, 0, result.output);
	});
});

const localRuntimeBoundaries = {
	name: 'orchbee-local-runtime',
	directory: 'crates/local-runtime',
	modules: [
		{
			module: 'standard_rights_native',
			cfg: 'windows',
			reason:
				'reviewed Win32 token restriction, attribute lists and process creation are isolated here',
		},
		{
			module: 'restart_manager_native',
			cfg: 'windows',
			reason: "reviewed Restart Manager sessions and reads of a file's holders are isolated here",
		},
		{
			module: 'retained_spawn_native',
			cfg: 'target_os = "macos"',
			reason: 'reviewed posix_spawn attributes, file actions and child waits are isolated here',
		},
		{
			module: 'host_capacity_native',
			cfg: 'target_os = "macos"',
			reason: 'reviewed Mach host statistics and sysctl reads are isolated here',
		},
		{
			module: 'process_identity_native',
			cfg: 'target_os = "macos"',
			reason:
				"reviewed libproc reads of a process's start time, program, children and open files are isolated here",
		},
	],
};

test('the Rust lint gate admits one package with several private boundaries on two platforms', () => {
	withFixture((root) => {
		admitUnsafeBoundaries(root, localRuntimeBoundaries);
		const result = runTask(root, 'lint');
		assert.equal(result.status, 0, result.output);
	});
});

test('the Rust lint gate rejects a private boundary under another platform cfg', () => {
	withFixture((root) => {
		admitUnsafeBoundaries(root, {
			...localRuntimeBoundaries,
			modules: localRuntimeBoundaries.modules.map(({ module, reason }) => ({
				module,
				cfg: 'unix',
				reason,
			})),
		});
		const result = runTask(root, 'lint');
		assert.notEqual(result.status, 0, result.output);
		assert.ok(
			result.output.includes('reasoned unsafe_code allow on private mod standard_rights_native'),
			result.output,
		);
	});
});

for (const [name, mutate, diagnostic] of [
	[
		'a public adapter module',
		(root, boundary) => {
			const path = join(root, boundary.directory, boundary.crateRoot);
			writeFileSync(
				path,
				readFileSync(path, 'utf8').replace(
					`mod ${boundary.module};`,
					`pub mod ${boundary.module};`,
				),
			);
		},
		(boundary) => `private mod ${boundary.module}`,
	],
	[
		'a commented declaration paired with a conditional escape',
		(root, boundary) => {
			const path = join(root, boundary.directory, boundary.crateRoot);
			const declaration = `#[cfg(windows)]
#[allow(
    unsafe_code,
    reason = "${boundary.reason}"
)]
mod ${boundary.module};`;
			writeFileSync(
				path,
				readFileSync(path, 'utf8').replace(
					declaration,
					`/* ${declaration} */
#[cfg(windows)]
#[cfg_attr(windows, allow(unsafe_code))]
mod ${boundary.module};`,
				),
			);
		},
		(boundary) => `reasoned unsafe_code allow on private mod ${boundary.module}`,
	],
	[
		'a missing crate-wide deny',
		(root, boundary) => {
			const path = join(root, boundary.directory, boundary.crateRoot);
			writeFileSync(path, readFileSync(path, 'utf8').replace('#![deny(unsafe_code)]\n\n', ''));
		},
		/crate-wide deny\(unsafe_code\)/u,
	],
	[
		'an unsafe escape in a safe sibling',
		(root, boundary) => {
			const path = join(root, boundary.directory, boundary.crateRoot);
			writeFileSync(path, `${readFileSync(path, 'utf8')}\nmod sibling;\n`);
			writeFileSync(
				join(root, boundary.directory, 'src/sibling.rs'),
				'#![allow(unsafe_code)]\npub(super) fn copy(value: &u8) -> u8 { unsafe { std::ptr::read(value) } }\n',
			);
		},
		(boundary) =>
			`Only ${boundary.directory}/${boundary.crateRoot} may contain the canonical unsafe_code allow`,
	],
	[
		'an unsafe Rust 2024 attribute in a safe sibling',
		(root, boundary) => {
			const path = join(root, boundary.directory, boundary.crateRoot);
			writeFileSync(path, `${readFileSync(path, 'utf8')}\nmod symbol;\n`);
			writeFileSync(
				join(root, boundary.directory, 'src/symbol.rs'),
				'#[unsafe(no_mangle)]\npub extern "C" fn fixture_symbol() {}\n',
			);
		},
		(boundary) => `contains unsafe Rust outside ${boundary.directory}/src/${boundary.module}.rs`,
	],
	[
		'a missing deny on the safe ABI test child',
		(root, boundary) => {
			const path = join(root, boundary.directory, `src/${boundary.module}.rs`);
			writeFileSync(path, readFileSync(path, 'utf8').replace('#[deny(unsafe_code)]\n', ''));
		},
		/must attach its adjacent tests with deny\(unsafe_code\)/u,
	],
	[
		'a commented-out safe ABI test attachment',
		(root, boundary) => {
			const path = join(root, boundary.directory, `src/${boundary.module}.rs`);
			const declaration = '#[cfg(test)]\n#[deny(unsafe_code)]\nmod tests;';
			writeFileSync(path, readFileSync(path, 'utf8').replace(declaration, `/* ${declaration} */`));
		},
		/must attach its adjacent tests with deny\(unsafe_code\)/u,
	],
	[
		'a nested unsafe adapter child',
		(root, boundary) => {
			writeFileSync(
				join(root, boundary.directory, 'src', boundary.module, 'hidden.rs'),
				'pub(super) fn copy(value: &u8) -> u8 { unsafe { std::ptr::read(value) } }\n',
			);
		},
		(boundary) =>
			`Only the denied safe test child may live below ${boundary.directory}/src/${boundary.module}`,
	],
	[
		'a widened mirrored Clippy policy',
		(root, boundary) => {
			const path = join(root, boundary.directory, 'Cargo.toml');
			writeFileSync(path, readFileSync(path, 'utf8').replace('wildcard_imports = "deny"', ''));
		},
		/mirrored Clippy policy/u,
	],
	[
		'a different package at the approved path',
		(root, boundary) => {
			const path = join(root, boundary.directory, 'Cargo.toml');
			writeFileSync(path, readFileSync(path, 'utf8').replace(boundary.name, 'unapproved-boundary'));
			const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
			assert.equal(lock.status, 0, lock.output);
		},
		/requires its exact package/u,
	],
]) {
	for (const boundary of windowsBoundaries) {
		test(`the Rust lint gate rejects ${name} in ${boundary.name}`, () => {
			withFixture((root) => {
				admitWindowsException(root, boundary);
				mutate(root, boundary);
				const result = runTask(root, 'lint');
				assert.notEqual(result.status, 0, result.output);
				if (typeof diagnostic === 'function')
					assert.ok(result.output.includes(diagnostic(boundary)), result.output);
				else assert.match(result.output, diagnostic);
				assert.ok(result.output.includes(boundary.directory), result.output);
			});
		});
	}
}

test('the Rust gate rejects production module globs and accepts explicit imports with parent test scope', () => {
	withFixture((root) => {
		const source = validLibrary.replace(
			'pub fn value() -> u8 { 7 }',
			'mod values { pub fn seven() -> u8 { 7 } }\nuse values::*;\npub fn value() -> u8 { seven() }',
		);
		writeFileSync(join(root, 'fixture/src/lib.rs'), source);
		const wildcard = runTask(root, 'lint');
		assert.equal(wildcard.status, 101, wildcard.output);
		assert.match(wildcard.output, /clippy::wildcard[-_]imports/u);

		writeFileSync(join(root, 'fixture/src/lib.rs'), source.replace('values::*', 'values::seven'));
		writeFileSync(
			join(root, 'fixture/src/tests.rs'),
			'use super::*;\n#[test] fn unit_contract() { assert_eq!(value(), 7); }\n',
		);
		const explicit = runTask(root, 'lint');
		assert.equal(explicit.status, 0, explicit.output);
	});
});

test('the Rust lint gate sees product-only warnings that a test-support dependency would hide', () => {
	withFixture((root) => {
		// A sibling's development dependency enables test-support, as an application's tests do;
		// feature unification under --all-targets would then mask the product build.
		const rootManifest = join(root, 'Cargo.toml');
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "consumer"]',
			),
		);
		const fixtureManifest = join(root, 'fixture/Cargo.toml');
		writeFileSync(
			fixtureManifest,
			`${readFileSync(fixtureManifest, 'utf8')}[features]\ntest-support = []\n`,
		);
		mkdirSync(join(root, 'consumer/src'), { recursive: true });
		writeFileSync(
			join(root, 'consumer/Cargo.toml'),
			'[package]\nname = "runner-consumer"\nversion = "0.0.0"\nedition.workspace = true\nrust-version.workspace = true\npublish = false\n[lints]\nworkspace = true\n[dev-dependencies]\nrunner-fixture = { path = "../fixture", features = ["test-support"] }\n',
		);
		writeFileSync(join(root, 'consumer/src/lib.rs'), 'pub fn consumer() {}\n');
		const source = validLibrary.replace(
			'pub fn value() -> u8 { 7 }',
			'mod values { pub(crate) const SEVEN: u8 = 7; }\nuse values::SEVEN;\npub fn value() -> u8 { 7 }\n#[cfg(feature = "test-support")]\npub fn support() -> u8 { SEVEN }',
		);
		writeFileSync(join(root, 'fixture/src/lib.rs'), source);
		const hidden = lintDependencyFixture(root);
		assert.equal(hidden.status, 101, hidden.output);
		assert.match(hidden.output, /unused import/u);

		writeFileSync(
			join(root, 'fixture/src/lib.rs'),
			source.replace('pub fn value() -> u8 { 7 }', 'pub fn value() -> u8 { SEVEN }'),
		);
		const used = runTask(root, 'lint');
		assert.equal(used.status, 0, used.output);
	});
});

for (const [name, declaration] of [
	['active', 'mod values;\npub fn value() -> u8 { values::seven() }'],
	['inactive target', '#[cfg(target_os = "none")]\nmod values;\npub fn value() -> u8 { 7 }'],
]) {
	test(`the Rust lint gate rejects src/mod.rs for an ${name} module`, () => {
		withFixture((root) => {
			mkdirSync(join(root, 'fixture/src/values'));
			writeFileSync(join(root, 'fixture/src/values/mod.rs'), 'pub fn seven() -> u8 { 7 }\n');
			writeFileSync(
				join(root, 'fixture/src/lib.rs'),
				validLibrary.replace('pub fn value() -> u8 { 7 }', declaration),
			);
			const result = runTask(root, 'lint');
			assert.notEqual(result.status, 0, result.output);
			assert.match(result.output, /fixture\/src\/values\/mod\.rs/u);
			assert.match(result.output, /docs\/RUST\.md#modules-and-visibility/u);
		});
	});
}

test('the Rust lint gate admits adjacent source modules and integration support without policing nonmembers', () => {
	withFixture((root) => {
		for (const directory of ['fixture/src/values', 'fixture/tests/support', 'nonmember/src'])
			mkdirSync(join(root, directory), { recursive: true });
		writeFileSync(join(root, 'fixture/src/values/numbers.rs'), 'pub(super) const SEVEN: u8 = 7;\n');
		writeFileSync(
			join(root, 'fixture/src/values.rs'),
			'mod numbers;\npub fn seven() -> u8 { numbers::SEVEN }\n',
		);
		writeFileSync(
			join(root, 'fixture/src/lib.rs'),
			validLibrary.replace(
				'pub fn value() -> u8 { 7 }',
				'mod values;\npub fn value() -> u8 { values::seven() }',
			),
		);
		writeFileSync(join(root, 'fixture/tests/support/mod.rs'), 'pub fn expected() -> u8 { 7 }\n');
		writeFileSync(
			join(root, 'fixture/tests/contract.rs'),
			'mod support;\n#[test] fn integration_contract() { assert_eq!(runner_fixture::value(), support::expected()); }\n',
		);
		writeFileSync(join(root, 'nonmember/src/mod.rs'), 'pub fn foreign() {}\n');
		const result = runTask(root, 'lint');
		assert.equal(result.status, 0, result.output);
	});
});

test('explicit package selection retains unit, integration and doc tests and rejects unknown members', () => {
	withFixture((root) => {
		const selected = run(root, process.execPath, [
			'scripts/run-rust-workspace.mjs',
			'test',
			'--package',
			'runner-fixture',
			'--verbose',
		]);
		assert.equal(selected.status, 0, selected.output);
		for (const name of ['unit_contract', 'integration_contract', 'Doc-tests runner_fixture'])
			assert.ok(selected.output.includes(name));
		const unknown = run(root, process.execPath, [
			'scripts/run-rust-workspace.mjs',
			'test',
			'--package',
			'missing',
		]);
		assert.notEqual(unknown.status, 0);
		assert.match(unknown.output, /Unknown or ambiguous Cargo workspace package/u);
	});
});

test('package selection lints the named members and still applies the workspace policies', () => {
	withFixture((root) => {
		const rootManifest = join(root, 'Cargo.toml');
		writeFileSync(
			rootManifest,
			readFileSync(rootManifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "sibling"]',
			),
		);
		mkdirSync(join(root, 'sibling/src'), { recursive: true });
		writeFileSync(
			join(root, 'sibling/Cargo.toml'),
			'[package]\nname = "runner-sibling"\nversion = "0.0.0"\nedition.workspace = true\nrust-version.workspace = true\npublish = false\n[lints]\nworkspace = true\n',
		);
		// A Clippy finding in a member the selection leaves out.
		writeFileSync(join(root, 'sibling/src/lib.rs'), 'pub fn sibling() { let unused = 1; }\n');
		const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
		assert.equal(lock.status, 0, lock.output);
		const lint = (...selection) =>
			run(root, process.execPath, ['scripts/run-rust-workspace.mjs', 'lint', ...selection]);
		const complete = lint();
		assert.notEqual(complete.status, 0, complete.output);
		assert.match(complete.output, /unused/u);
		const selected = lint('--package', 'runner-fixture');
		assert.equal(selected.status, 0, selected.output);
		// A source policy finding outside the selection still fails: policies are not scoped.
		mkdirSync(join(root, 'sibling/src/values'));
		writeFileSync(join(root, 'sibling/src/values/mod.rs'), 'pub fn seven() -> u8 { 7 }\n');
		const policy = lint('--package', 'runner-fixture');
		assert.notEqual(policy.status, 0, policy.output);
		assert.match(policy.output, /sibling\/src\/values\/mod\.rs/u);
	});
});

test('the test parts together run every test exactly once', () => {
	withFixture((root) => {
		// The shape of the real client package: one binary, a test target for each one a part names
		// and another one.
		const manifest = join(root, 'Cargo.toml');
		writeFileSync(
			manifest,
			readFileSync(manifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "client"]',
			),
		);
		for (const directory of ['client/src', 'client/tests'])
			mkdirSync(join(root, directory), { recursive: true });
		writeFileSync(
			join(root, 'client/Cargo.toml'),
			'[package]\nname = "orchbee"\nversion = "0.0.0"\nedition.workspace = true\nrust-version.workspace = true\npublish = false\n',
		);
		writeFileSync(
			join(root, 'client/src/main.rs'),
			'fn main() {}\n#[cfg(test)]\nmod tests {\n\t#[test]\n\tfn client_unit() {}\n}\n',
		);
		const clientTargets = [...heavyClientTests, ...longCommandTests, 'commands'];
		for (const target of clientTargets)
			writeFileSync(join(root, `client/tests/${target}.rs`), `#[test]\nfn client_${target}() {}\n`);
		const lock = run(root, 'cargo', ['generate-lockfile', '--offline']);
		assert.equal(lock.status, 0, lock.output);
		const tests = [
			'unit_contract',
			'integration_contract',
			'lib.rs - value',
			'client_unit',
			...clientTargets.map((target) => `client_${target}`),
		];
		const ranIn = new Map(tests.map((name) => [name, []]));
		for (const part of testParts) {
			const result = run(root, process.execPath, [
				'scripts/run-rust-workspace.mjs',
				'test',
				'--part',
				part,
				'--verbose',
			]);
			assert.equal(result.status, 0, result.output);
			for (const name of tests)
				if (
					new RegExp(`^test .*${name.replace('.', String.raw`\.`)}.* \\.\\.\\. ok$`, 'mu').test(
						result.output,
					)
				)
					ranIn.get(name).push(part);
		}
		for (const [name, ranInParts] of ranIn)
			assert.equal(ranInParts.length, 1, `${name} ran in: ${ranInParts.join(', ') || 'no part'}`);
		const both = run(root, process.execPath, [
			'scripts/run-rust-workspace.mjs',
			'test',
			'--part',
			'client',
			'--package',
			'orchbee',
		]);
		assert.notEqual(both.status, 0);
		assert.match(both.output, /--part and --package/u);
	});
});

test('affected Rust docs include only eligible library targets in mixed and binary-only selections', () => {
	withFixture((root) => {
		const manifest = join(root, 'Cargo.toml');
		writeFileSync(
			manifest,
			readFileSync(manifest, 'utf8').replace(
				'members = ["fixture"]',
				'members = ["fixture", "binary"]',
			),
		);
		mkdirSync(join(root, 'binary/src'), { recursive: true });
		writeFileSync(
			join(root, 'binary/Cargo.toml'),
			'[package]\nname = "runner-binary"\nversion = "0.0.0"\nedition = "2024"\n',
		);
		writeFileSync(
			join(root, 'binary/src/main.rs'),
			'fn main() {}\n#[test] fn binary_contract() {}\n',
		);
		const libraryManifest = join(root, 'fixture/Cargo.toml');
		writeFileSync(
			libraryManifest,
			readFileSync(libraryManifest, 'utf8') + '\n[lib]\nname = "renamed_library"\n',
		);
		for (const file of ['fixture/src/lib.rs', 'fixture/tests/contract.rs']) {
			const target = join(root, file);
			writeFileSync(
				target,
				readFileSync(target, 'utf8').replaceAll('runner_fixture', 'renamed_library'),
			);
		}
		assert.equal(run(root, 'cargo', ['generate-lockfile', '--offline']).status, 0);
		const args = [
			'scripts/run-rust-workspace.mjs',
			'test',
			'--verbose',
			'--package',
			'runner-binary',
		];
		const binary = run(root, process.execPath, args);
		assert.equal(binary.status, 0, binary.output);
		assert.match(binary.output, /binary_contract/u);
		assert.doesNotMatch(binary.output, /cargo documentation tests/u);
		const mixed = run(root, process.execPath, [...args, '--package', 'runner-fixture']);
		assert.equal(mixed.status, 0, mixed.output);
		assert.match(mixed.output, /Doc-tests renamed_library/u);
		assert.match(mixed.output, /binary_contract/u);
		writeFileSync(libraryManifest, readFileSync(libraryManifest, 'utf8') + 'doctest = false\n');
		const disabled = run(root, process.execPath, [...args, '--package', 'runner-fixture']);
		assert.equal(disabled.status, 0, disabled.output);
		assert.doesNotMatch(disabled.output, /cargo documentation tests/u);
	});
});
