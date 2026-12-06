import { websiteDemoMessages } from '@orchbee/i18n';

import {
	demoTextWidth,
	expandDemoTabs,
	span,
	type DemoLine,
	type DemoSpan,
	type DemoStyle,
} from '../../screen';
import type { DemoAgentLabel } from '../../terminal';
import type { DemoShellOutput, DemoShellPlace } from './shell-environment';
import type { DemoShellCommand, DemoShellIo } from './shell-io';
import { runOrchbeeCommand } from './runOrchbeeCommand';

const DIM: DemoStyle = { dim: true };
const RED: DemoStyle = { foreground: 'red' };
const GREEN: DemoStyle = { foreground: 'green' };
const FOLDER: DemoStyle = { bold: true, foreground: 'blue' };
const MAXIMUM_FILE_LINES = 200;
/** A terminal's tab stops, eight columns apart. */
const TERMINAL_TAB_WIDTH = 8;

function help(io: DemoShellIo): number {
	const rows = [
		['claude, codex, agy, opencode', websiteDemoMessages.shellHelpAgents],
		['orchbee agent list', websiteDemoMessages.shellHelpList],
		['orchbee agent start codex --split right', websiteDemoMessages.shellHelpStart],
		['orchbee agent start antigravity --child', websiteDemoMessages.shellHelpChild],
		['ls, cat, cd, git status, git log, npm test', websiteDemoMessages.shellHelpFiles],
	] as const;
	const width = Math.max(...rows.map(([command]) => demoTextWidth(command))) + 3;
	io.print(
		(intl) => [span(intl.formatMessage(websiteDemoMessages.shellHelpTitle))],
		...rows.map(
			([command, description]): DemoShellOutput =>
				(intl) => [
					span(`  ${command.padEnd(width)}`, { foreground: 'cyan' }),
					span(intl.formatMessage(description), DIM),
				],
		),
	);
	return 0;
}

function joinPath(base: string, name: string): string {
	return base.endsWith('/') ? `${base}${name}` : `${base}/${name}`;
}

function resolveFile(place: DemoShellPlace, target: string): string {
	if (target.startsWith('/')) return target;
	const parts = place.path.split('/');
	for (const part of target.split('/')) {
		if (part === '' || part === '.') continue;
		if (part === '..') parts.pop();
		else parts.push(part);
	}
	return parts.join('/') || '/';
}

/** Lays names out down columns at the terminal's width, as `ls` does for a terminal. */
function layOutColumns(
	entries: readonly { readonly directory: boolean; readonly name: string }[],
	columns: number,
): DemoLine[] {
	const cell = Math.max(...entries.map((entry) => demoTextWidth(entry.name))) + 2;
	const perRow = Math.max(1, Math.floor(columns / cell));
	const rowCount = Math.ceil(entries.length / perRow);
	const rows: DemoLine[] = [];
	for (let row = 0; row < rowCount; row += 1) {
		const line: DemoSpan[] = [];
		for (let column = 0; column * rowCount + row < entries.length; column += 1) {
			const entry = entries[column * rowCount + row];
			if (entry === undefined) continue;
			const last = (column + 1) * rowCount + row >= entries.length;
			const padding = last ? '' : ' '.repeat(cell - demoTextWidth(entry.name));
			line.push(span(entry.name, entry.directory ? FOLDER : undefined), span(padding));
		}
		rows.push(line);
	}
	return rows;
}

function list(io: DemoShellIo): number {
	const all = io.args.some((arg) => arg.startsWith('-') && arg.includes('a'));
	const targets = io.args.filter((arg) => !arg.startsWith('-'));
	const target = targets[0];
	const path = target === undefined ? io.place.path : resolveFile(io.place, target);
	const entries = io.environment.listDirectory(path);
	if (entries === null) {
		io.print([span(`ls: ${target ?? path}: No such file or directory`)]);
		return 1;
	}
	const shown = entries.filter((entry) => all || !entry.name.startsWith('.'));
	if (shown.length > 0) io.print(...layOutColumns(shown, io.columns));
	return 0;
}

function concatenate(io: DemoShellIo): number {
	let status = 0;
	for (const target of io.args) {
		const content = io.environment.readFile(resolveFile(io.place, target));
		if (content === null) {
			io.print([span(`cat: ${target}: No such file or directory`)]);
			status = 1;
			continue;
		}
		const lines = content.replace(/\n$/u, '').split('\n');
		io.print(
			...lines
				.slice(0, MAXIMUM_FILE_LINES)
				.map((line): DemoLine => [span(expandDemoTabs(line, TERMINAL_TAB_WIDTH))]),
		);
	}
	return status;
}

function changeDirectory(io: DemoShellIo): number {
	const target = io.args[0] ?? '~';
	const place = io.environment.resolveDirectory(io.place, target);
	if (place === null) {
		io.print([span(`cd: no such file or directory: ${target}`)]);
		return 1;
	}
	io.changeDirectory(place);
	return 0;
}

function git(io: DemoShellIo): number {
	const repository = io.place.repository;
	const [subcommand, ...rest] = io.args;
	if (subcommand === undefined || subcommand === '--help') {
		io.print([span('usage: git [--version] [--help] <command> [<args>]')]);
		return subcommand === undefined ? 1 : 0;
	}
	if (repository === null) {
		io.print([span('fatal: not a git repository (or any of the parent directories): .git')]);
		return 128;
	}
	switch (subcommand) {
		case 'status': {
			const lines: DemoLine[] = [[span(`On branch ${repository.branch}`)]];
			if (repository.ahead > 0) {
				const commits = repository.ahead === 1 ? 'commit' : 'commits';
				lines.push(
					[
						span(
							`Your branch is ahead of 'origin/${repository.branch}' by ${repository.ahead} ${commits}.`,
						),
					],
					[span('  (use "git push" to publish your local commits)')],
				);
			} else {
				lines.push([span(`Your branch is up to date with 'origin/${repository.branch}'.`)]);
			}
			const modified = repository.changes.filter((change) => change.state === 'modified');
			const added = repository.changes.filter((change) => change.state === 'added');
			if (modified.length > 0) {
				lines.push(
					[],
					[span('Changes not staged for commit:')],
					[span('  (use "git add <file>..." to update what will be committed)')],
					[span('  (use "git restore <file>..." to discard changes in working directory)')],
					...modified.map((change): DemoLine => [span(`        modified:   ${change.path}`, RED)]),
				);
			}
			if (added.length > 0) {
				lines.push(
					[],
					[span('Untracked files:')],
					[span('  (use "git add <file>..." to include in what will be committed)')],
					...added.map((change): DemoLine => [span(`        ${change.path}`, RED)]),
				);
			}
			lines.push(
				[],
				repository.changes.length === 0
					? [span('nothing to commit, working tree clean')]
					: [span('no changes added to commit (use "git add" and/or "git commit -a")')],
			);
			io.print(...lines);
			return 0;
		}
		case 'log':
			io.print(
				...repository.log.map(
					(commit): DemoLine => [
						span(commit.hash, { foreground: 'yellow' }),
						...(commit.refs === null
							? []
							: [
									span(' (', { foreground: 'yellow' }),
									span(commit.refs, { bold: true, foreground: 'cyan' }),
									span(')', { foreground: 'yellow' }),
								]),
						span(` ${commit.subject}`),
					],
				),
			);
			return 0;
		case 'diff':
			io.print(
				...repository.diff.map((raw): DemoLine => {
					const line = expandDemoTabs(raw, TERMINAL_TAB_WIDTH);
					if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ')) {
						return [span(line, { bold: true })];
					}
					if (line.startsWith('@@')) return [span(line, { foreground: 'cyan' })];
					if (line.startsWith('+')) return [span(line, GREEN)];
					if (line.startsWith('-')) return [span(line, RED)];
					return [span(line)];
				}),
			);
			return 0;
		case 'branch':
			io.print([span('* '), span(repository.branch, GREEN)]);
			return 0;
		default:
			io.print([
				span(`git: '${[subcommand, ...rest].join(' ')}' is not a git command. See 'git --help'.`),
			]);
			return 1;
	}
}

function readPackage(io: DemoShellIo): { readonly name: string; readonly version: string } | null {
	const manifest = io.environment.readFile(joinPath(io.place.path, 'package.json'));
	if (manifest === null) return null;
	const name = /"name"\s*:\s*"([^"]+)"/u.exec(manifest)?.[1] ?? 'app';
	const version = /"version"\s*:\s*"([^"]+)"/u.exec(manifest)?.[1] ?? '0.0.0';
	return { name, version };
}

/** The test files under the current folder, as a test runner finds them. */
function findTests(io: DemoShellIo, path: string, depth: number, found: string[]): void {
	const entries = io.environment.listDirectory(path);
	if (entries === null || depth > 4) return;
	for (const entry of entries) {
		if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
		const child = joinPath(path, entry.name);
		if (entry.directory) findTests(io, child, depth + 1, found);
		else if (/\.test\.[cm]?[jt]sx?$/u.test(entry.name)) found.push(child);
	}
}

function clockTime(): string {
	const now = new Date();
	return [now.getHours(), now.getMinutes(), now.getSeconds()]
		.map((part) => String(part).padStart(2, '0'))
		.join(':');
}

async function runTests(io: DemoShellIo, runner: string, watch: boolean): Promise<number> {
	const manifest = readPackage(io);
	if (manifest === null) return missingManifest(io, runner);
	const found: string[] = [];
	findTests(io, io.place.path, 0, found);
	io.print(
		[],
		[span(`> ${manifest.name}@${manifest.version} test`)],
		[span(watch ? '> vitest run --watch' : '> vitest run')],
		[],
	);
	await io.wait(500);
	io.print(
		[span(' RUN ', { bold: true, foreground: 'cyan' }), span(` v3.2.4 ${io.place.path}`, DIM)],
		[],
	);
	let tests = 0;
	const started = io.now();
	for (const [index, file] of found.entries()) {
		await io.wait(260 + ((index * 137) % 300));
		const count = 3 + ((file.length * 7) % 9);
		tests += count;
		const relative = file.slice(io.place.path.length + 1);
		io.print([
			span(' ✓ ', GREEN),
			span(relative),
			span(` (${count} tests) `, DIM),
			span(`${12 + ((index * 53) % 70)}ms`, { foreground: 'yellow' }),
		]);
	}
	await io.wait(200);
	const seconds = ((io.now() - started) / 1_000 + 0.4).toFixed(2);
	io.print(
		[],
		[
			span(' Test Files ', DIM),
			span(` ${found.length} passed`, { bold: true, foreground: 'green' }),
			span(` (${found.length})`, DIM),
		],
		[
			span('      Tests ', DIM),
			span(` ${tests} passed`, { bold: true, foreground: 'green' }),
			span(` (${tests})`, DIM),
		],
		[span('   Start at ', DIM), span(` ${clockTime()}`)],
		[span('   Duration ', DIM), span(` ${seconds}s`)],
		[],
	);
	if (!watch) return 0;
	io.print(
		[
			span(' PASS ', { bold: true, foreground: 'green' }),
			span(' Waiting for file changes...', GREEN),
		],
		[span('       press h to show help, press q to quit', DIM)],
	);
	return await new Promise<number>(() => undefined);
}

async function runDevServer(io: DemoShellIo): Promise<number> {
	const manifest = readPackage(io);
	if (manifest === null) return missingManifest(io, 'npm');
	const vite = io.environment.readFile(joinPath(io.place.path, 'vite.config.ts')) !== null;
	io.print([], [span(`> ${manifest.name}@${manifest.version} dev`)]);
	if (vite) {
		io.print([span('> vite')], []);
		await io.wait(420);
		io.print(
			[
				span('  VITE', { bold: true, foreground: 'green' }),
				span(' v7.1.3', { foreground: 'green' }),
				span('  ready in ', DIM),
				span('412', { bold: true }),
				span(' ms', DIM),
			],
			[],
			[
				span('  ➜  ', GREEN),
				span('Local', { bold: true }),
				span(':   '),
				span('http://localhost:5173/', { foreground: 'cyan' }),
			],
			[span('  ➜  ', GREEN), span('Network', { bold: true }), span(': use --host to expose', DIM)],
			[span('  ➜  ', GREEN), span('press h + enter to show help', DIM)],
		);
	} else {
		io.print([span('> tsx watch src/server.ts')], []);
		await io.wait(600);
		io.print([span('Server listening on http://localhost:3000', GREEN)]);
	}
	return await new Promise<number>(() => undefined);
}

function missingManifest(io: DemoShellIo, runner: string): number {
	io.print(
		[span(`${runner} error code ENOENT`, RED)],
		[span(`${runner} error path ${joinPath(io.place.path, 'package.json')}`, RED)],
	);
	return 254;
}

function packageScript(runner: string): DemoShellCommand {
	return (io) => {
		const words = io.args.filter((arg) => arg !== 'run');
		const script = words[0];
		if (script === 'test' || script === 't')
			return runTests(io, runner, io.args.includes('--watch'));
		if (script === 'dev' || script === 'start') return runDevServer(io);
		if (script === 'install' || script === 'i') {
			io.print([], [span('up to date, audited 214 packages in 812ms')], []);
			return 0;
		}
		if (script === undefined) {
			io.print([span(`Usage: ${runner} <command>`)]);
			return 1;
		}
		io.print([span(`${runner} error Missing script: "${script}"`, RED)]);
		return 1;
	};
}

function echo(io: DemoShellIo): number {
	io.print([span(io.args.join(' '))]);
	return 0;
}

function printWorkingDirectory(io: DemoShellIo): number {
	io.print([span(io.place.path)]);
	return 0;
}

function clear(io: DemoShellIo): number {
	io.clear();
	return 0;
}

function launch(label: DemoAgentLabel): DemoShellCommand {
	return (io) => {
		io.launchAgent(label);
		return 0;
	};
}

/** The commands the demo shell runs; any other name is not found, as in a real shell. */
export const DEMO_SHELL_COMMANDS: ReadonlyMap<string, DemoShellCommand> = new Map<
	string,
	DemoShellCommand
>([
	['agy', launch('agy')],
	['cat', concatenate],
	['cd', changeDirectory],
	['claude', launch('claude')],
	['clear', clear],
	['codex', launch('codex')],
	['echo', echo],
	['exit', () => 0],
	['git', git],
	['help', help],
	['ls', list],
	['npm', packageScript('npm')],
	['opencode', launch('opencode')],
	['orchbee', runOrchbeeCommand],
	['pnpm', packageScript('pnpm')],
	['pwd', printWorkingDirectory],
	[
		'whoami',
		(io) => {
			io.print([span('demo')]);
			return 0;
		},
	],
]);
