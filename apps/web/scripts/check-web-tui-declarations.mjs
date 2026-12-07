// Holds `src/web-tui.d.ts`, the application's declarations of the terminal interface's browser
// module, to the declarations wasm-bindgen writes beside the module, which are the authority. Each
// type and interface the application declares must be the module's own, and each class must offer
// what the application declares of it, its constructor taking what the module's takes. The demo's
// scripts run it once they built the module.
//
//   node apps/web/scripts/check-web-tui-declarations.mjs
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const applicationDirectory = path.resolve(import.meta.dirname, '..');
const declared = path.join(applicationDirectory, 'src', 'web-tui.d.ts');
const metadata = JSON.parse(
	execFileSync('cargo', ['metadata', '--format-version', '1', '--no-deps', '--locked'], {
		cwd: path.join(applicationDirectory, 'crates', 'tui'),
		encoding: 'utf8',
		maxBuffer: 16 * 1024 ** 2,
	}),
);
const generated = path.join(metadata.target_directory, 'web-tui', 'web_tui.d.ts');

const source = readFileSync(declared, 'utf8');
// One assertion per declaration, each on its own line of the fixture, after the lines before them.
const lines = [
	"import type * as Declared from './declared.js';",
	"import type * as Generated from './generated.js';",
	'type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;',
	'type Offers<A, B> = [A] extends [B] ? true : false;',
];
const asserted = new Map();
const assert = (name, type) => {
	lines.push(`export const check${lines.length}: ${type} = true;`);
	asserted.set(lines.length, name);
};
for (const [, kind, name] of source.matchAll(
	/^export (?:declare )?(type|interface|class) (\w+)/gmu,
)) {
	if (kind !== 'class') {
		assert(name, `Same<Declared.${name}, Generated.${name}>`);
		continue;
	}
	assert(name, `Offers<Generated.${name}, Declared.${name}>`);
	const body = new RegExp(`^export declare class ${name} \\{\\n([\\s\\S]*?)^\\}`, 'mu').exec(
		source,
	);
	if (body?.[1] !== undefined && /^\s*constructor\(/mu.test(body[1])) {
		assert(
			`${name}'s constructor`,
			`Same<ConstructorParameters<typeof Declared.${name}>, ConstructorParameters<typeof Generated.${name}>>`,
		);
	}
}
if (asserted.size === 0) throw new Error(`${declared} declares nothing`);

const fixture = mkdtempSync(path.join(tmpdir(), 'orchbee-web-tui-declarations-'));
try {
	copyFileSync(declared, path.join(fixture, 'declared.d.ts'));
	copyFileSync(generated, path.join(fixture, 'generated.d.ts'));
	writeFileSync(path.join(fixture, 'check.ts'), `${lines.join('\n')}\n`);
	try {
		execFileSync(
			process.execPath,
			[
				path.join(metadata.workspace_root, 'node_modules', 'typescript', 'bin', 'tsc'),
				'--noEmit',
				'--strict',
				'--skipLibCheck',
				'false',
				'--target',
				'ESNext',
				'--module',
				'ESNext',
				'--moduleResolution',
				'bundler',
				'--lib',
				'ESNext,DOM',
				path.join(fixture, 'check.ts'),
			],
			{ cwd: fixture, encoding: 'utf8' },
		);
	} catch (error) {
		const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
		const differing = [...output.matchAll(/check\.ts\((\d+),/gu)]
			.map(([, line]) => asserted.get(Number(line)))
			.filter((name) => name !== undefined);
		throw new Error(
			differing.length === 0
				? `${declared} or ${generated} does not type-check:\n${output}`
				: `${declared} declares ${[...new Set(differing)].join(', ')} otherwise than ${generated}:\n${output}`,
			{ cause: error },
		);
	}
} finally {
	rmSync(fixture, { force: true, recursive: true });
}
process.stdout.write(`web-tui: ${asserted.size} declarations agree with the module's\n`);
