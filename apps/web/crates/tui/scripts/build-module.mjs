// Builds the browser module of the Orchbee TUI and holds it to its download budget. Cargo's `wasm`
// profile compiles `web-tui` for `wasm32-unknown-unknown`; wasm-bindgen, which must be the version
// `Cargo.lock` resolves for the crate and which `mise.toml` pins, writes the module and its
// JavaScript and TypeScript bindings to `web-tui` in Cargo's target directory, without the name
// section that only a debugger reads. The bindings are for a bundler, which loads the module when
// the page first imports them. The build fails when the module, compressed as a page downloads it,
// exceeds the budget.
//
//   node apps/web/crates/tui/scripts/build-module.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const budgetBytes = 2.5 * 1024 * 1024;
const crateDirectory = path.resolve(import.meta.dirname, '..');
const target = 'wasm32-unknown-unknown';

const metadata = JSON.parse(
	execFileSync('cargo', ['metadata', '--format-version', '1', '--no-deps', '--locked'], {
		cwd: crateDirectory,
		encoding: 'utf8',
		maxBuffer: 16 * 1024 ** 2,
	}),
);
const lock = readFileSync(path.join(metadata.workspace_root, 'Cargo.lock'), 'utf8');
const locked = /^name = "wasm-bindgen"\r?\nversion = "([^"]+)"$/mu.exec(lock)?.[1];
if (locked === undefined) throw new Error('Cargo.lock resolves no wasm-bindgen for web-tui');
let installed = 'no wasm-bindgen on PATH';
try {
	installed = execFileSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).trim();
} catch {
	// Reported with the expected version below.
}
if (installed !== `wasm-bindgen ${locked}`) {
	throw new Error(
		`web-tui needs wasm-bindgen ${locked}, the version Cargo.lock resolves; found ${installed}. Install the version mise.toml pins.`,
	);
}

execFileSync(
	'cargo',
	['build', '--package', 'web-tui', '--target', target, '--profile', 'wasm', '--locked'],
	{ cwd: crateDirectory, stdio: 'inherit' },
);
const output = path.join(metadata.target_directory, 'web-tui');
execFileSync(
	'wasm-bindgen',
	[
		'--target',
		'bundler',
		'--remove-name-section',
		'--out-dir',
		output,
		path.join(metadata.target_directory, target, 'wasm', 'web_tui.wasm'),
	],
	{ stdio: 'inherit' },
);

const module = readFileSync(path.join(output, 'web_tui_bg.wasm'));
const compressed = brotliCompressSync(module, {
	params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY },
}).length;
process.stdout.write(
	`web-tui: ${module.length} bytes, ${compressed} with Brotli, budget ${budgetBytes}; ${output}\n`,
);
if (compressed > budgetBytes) {
	throw new Error(`web-tui exceeds its budget: ${compressed} compressed bytes of ${budgetBytes}`);
}
