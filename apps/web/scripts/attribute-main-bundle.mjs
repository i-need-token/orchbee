// Attributes the web app's main bundle, the scripts and stylesheet that its page loads first, to
// source lines and to the commits since a baseline, through the source maps of a production build.
// `apps/web/docs/workbench.md#file-bar-main-bundle-cost` says when to run it and how to read it.
//
//   node apps/web/scripts/attribute-main-bundle.mjs --baseline <commit> [--shared <commits>] [--other <commits>]
//
// `--shared` and `--other` take comma-separated commits since the baseline: improvements to shared
// systems that the measured feature brought, and features that are not the measured one. The build
// reads the workspace packages' `dist`, so build them for the checkout first.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';

import { createRsbuild, loadConfig, mergeRsbuildConfig } from '@rsbuild/core';

const { values: options } = parseArgs({
	options: {
		baseline: { type: 'string' },
		other: { default: '', type: 'string' },
		shared: { default: '', type: 'string' },
	},
});
if (options.baseline === undefined) {
	throw new Error('Pass --baseline <commit>, the last commit before the measured feature.');
}

const appDirectory = fileURLToPath(new URL('..', import.meta.url));
const repository = execFileSync('git', ['-C', appDirectory, 'rev-parse', '--show-toplevel'], {
	encoding: 'utf8',
}).trim();
// Paths that Git prints and takes are relative to the repository root.
const git = (...args) =>
	execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
const fullCommit = (commit) => git('rev-parse', '--verify', `${commit}^{commit}`).trim();
const commitSet = (list) => new Set(list.split(',').filter(Boolean).map(fullCommit));
const baseline = fullCommit(options.baseline);
const shared = commitSet(options.shared);
const other = commitSet(options.other);
/** The class that `--shared` or `--other` gives a commit; the measured feature's own are `feature`. */
function classOf(commit) {
	if (shared.has(commit)) return 'shared';
	if (other.has(commit)) return 'other';
	return 'feature';
}
const format = (value) => value.toLocaleString('en-US');
const print = (line) =>
	process.stdout.write(`${line}
`);

/** Builds the app as `pnpm build` does, with hidden source maps, which leave every file unchanged. */
async function build() {
	process.env.NODE_ENV = 'production';
	process.chdir(appDirectory);
	const { content } = await loadConfig({
		command: 'build',
		cwd: appDirectory,
		envMode: 'production',
	});
	const rsbuild = await createRsbuild({
		cwd: appDirectory,
		rsbuildConfig: mergeRsbuildConfig(content, {
			logLevel: 'error',
			mode: 'production',
			output: {
				cleanDistPath: true,
				distPath: { root: outDirectory },
				sourceMap: { css: true, js: 'hidden-source-map' },
			},
		}),
	});
	const result = await rsbuild.build();
	await result?.close?.();
}

/** The scripts and stylesheets that the built page names, in its order. */
function mainBundle() {
	const html = readFileSync(path.join(outDirectory, 'index.html'), 'utf8');
	const named = (pattern, kind) =>
		[...html.matchAll(pattern)].map(([, name]) => {
			const file = path.join(outDirectory, name);
			return {
				kind,
				map: JSON.parse(readFileSync(`${file}.map`, 'utf8')),
				name,
				text: readFileSync(file, 'utf8'),
			};
		});
	return [
		...named(/<script[^>]*\ssrc="\/([^"]+\.js)"/gu, 'script'),
		...named(/<link[^>]*\shref="\/([^"]+\.css)"/gu, 'stylesheet'),
	];
}

const BASE64 = new Map(
	[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].map((digit, index) => [
		digit,
		index,
	]),
);

/** Decodes source map v3 mappings into absolute [column, source, line] segments per generated line. */
function decodeMappings(mappings) {
	const position = { line: 0, source: 0 };
	return mappings.split(';').map((lineText) => {
		let column = 0;
		return lineText
			.split(',')
			.filter(Boolean)
			.map((segmentText) => {
				const values = [];
				let value = 0;
				let shift = 0;
				for (const digit of segmentText) {
					const bits = BASE64.get(digit);
					if (bits === undefined) throw new Error(`The source map has the invalid digit ${digit}.`);
					value += (bits & 31) << shift;
					if (bits & 32) shift += 5;
					else {
						values.push(value & 1 ? -(value >>> 1) : value >>> 1);
						value = 0;
						shift = 0;
					}
				}
				column += values[0];
				if (values.length < 4) return [column, null, -1];
				position.source += values[1];
				position.line += values[2];
				return [column, position.source, position.line + 1];
			});
	});
}

/** The repository path of a source map source, or a label for code no source file holds. */
function sourcePath(mapDirectory, source) {
	if (source.startsWith('webpack://')) return `(bundler) ${source.replace(/^webpack:\/+/u, '')}`;
	const relative = path.relative(
		repository,
		path.resolve(mapDirectory, source.replace(/\?.*$/u, '')),
	);
	return relative.startsWith('..') ? `(outside) ${relative}` : relative.split(path.sep).join('/');
}

/** Splits a file into spans of UTF-16 offsets, each with the source and line it came from. */
function spansOf(file) {
	const mapDirectory = path.dirname(path.join(outDirectory, file.name));
	const sources = file.map.sources.map((source) => sourcePath(mapDirectory, source));
	const decoded = decodeMappings(file.map.mappings);
	const spans = [];
	const lines = file.text.split('\n');
	let offset = 0;
	for (const [index, line] of lines.entries()) {
		const segments = decoded[index] ?? [];
		const first = segments[0]?.[0] ?? line.length;
		if (first > 0)
			spans.push({ end: offset + first, line: -1, source: '(unmapped)', start: offset });
		for (const [segmentIndex, [column, source, sourceLine]] of segments.entries()) {
			const end = segments[segmentIndex + 1]?.[0] ?? line.length;
			if (end <= column) continue;
			spans.push({
				end: offset + end,
				line: sourceLine,
				source: source === null ? '(unmapped)' : sources[source],
				start: offset + column,
			});
		}
		offset += line.length + (index < lines.length - 1 ? 1 : 0);
	}
	for (const span of spans) span.bytes = Buffer.byteLength(file.text.slice(span.start, span.end));
	return spans;
}

/**
 * Gives every span of a file changed since the baseline the commit that last changed its line, and
 * returns those commits' subjects. Spans of older lines and of unchanged files keep no commit.
 */
function attributeLines(files) {
	const changed = new Set(
		git('diff', '--name-only', `${baseline}..HEAD`).split('\n').filter(Boolean),
	);
	const sources = new Set(files.flatMap((file) => file.spans.map((span) => span.source)));
	const lineCommits = new Map();
	for (const source of [...sources].filter((candidate) => changed.has(candidate))) {
		const commits = [];
		const older = new Set();
		let current = null;
		for (const line of git('blame', '--porcelain', `${baseline}..HEAD`, '--', source).split('\n')) {
			const header = /^([0-9a-f]{40}) \d+ (\d+)/u.exec(line);
			if (header !== null) {
				current = header[1];
				commits[Number(header[2])] = current;
			} else if (line === 'boundary' && current !== null) older.add(current);
		}
		lineCommits.set(
			source,
			commits.map((commit) => (older.has(commit) ? undefined : commit)),
		);
	}
	for (const file of files) {
		for (const span of file.spans) span.commit = lineCommits.get(span.source)?.[span.line];
	}
	const subjects = new Map();
	for (const line of git('log', '--format=%H %s', `${baseline}..HEAD`)
		.split('\n')
		.filter(Boolean)) {
		subjects.set(line.slice(0, 40), line.slice(41));
	}
	return subjects;
}

/** The group of a span changed since the baseline: its commit's class, then its module. */
function groupOf(span) {
	if (other.has(span.commit)) return 'other features';
	if (shared.has(span.commit)) return `shared: ${span.commit.slice(0, 9)}`;
	const message = /^packages\/i18n\/src\/(?:descriptors|locales\/[^/]+)\/([^/]+)\.ts$/u.exec(
		span.source,
	);
	if (message !== null) return `messages: ${message[1]}`;
	const web = /^apps\/web\/src\/([^/]+)\/(?:([^/]+)\/)?/u.exec(span.source);
	if (web !== null)
		return web[1] === 'workbench-client' && web[2] !== undefined
			? `web: ${web[1]}/${web[2]}`
			: `web: ${web[1]}`;
	const workspace = /^(?:packages|apps)\/([^/]+)\//u.exec(span.source);
	return workspace === null ? `source: ${span.source}` : `workspace: ${workspace[1]}`;
}

/** The gzip size of the files with the spans that `remove` selects cut out. */
function gzipWithout(files, remove) {
	let total = 0;
	for (const file of files) {
		const parts = [];
		let at = 0;
		for (const span of file.spans) {
			if (!remove(span)) continue;
			parts.push(file.text.slice(at, span.start));
			at = span.end;
		}
		parts.push(file.text.slice(at));
		total += gzipSync(parts.join(''), { level: 9 }).length;
	}
	return total;
}

function report(files, kind) {
	const full = gzipWithout(files, () => false);
	const raw = files.reduce((sum, file) => sum + Buffer.byteLength(file.text), 0);
	print(`\n${kind}s: ${files.map((file) => file.name).join(', ')}`);
	print(`  total            raw ${format(raw).padStart(10)}  gzip ${format(full).padStart(9)}`);
	const since = (select) => {
		let bytes = 0;
		for (const file of files)
			for (const span of file.spans)
				if (span.commit !== undefined && select(span)) bytes += span.bytes;
		const gzip = full - gzipWithout(files, (span) => span.commit !== undefined && select(span));
		return `raw ${format(bytes).padStart(10)}  gzip ${format(gzip).padStart(9)}`;
	};
	const feature = (span) => classOf(span.commit) === 'feature';
	print(`  lines since the baseline`);
	print(`    all            ${since(() => true)}`);
	print(`    feature        ${since(feature)}`);
	print(`    --shared       ${since((span) => shared.has(span.commit))}`);
	print(`    --other        ${since((span) => other.has(span.commit))}`);
	const groups = new Map();
	for (const file of files) {
		for (const span of file.spans) {
			if (span.commit === undefined) continue;
			const name = groupOf(span);
			const group = groups.get(name) ?? { raw: 0, sources: new Map() };
			group.raw += span.bytes;
			group.sources.set(span.source, (group.sources.get(span.source) ?? 0) + span.bytes);
			groups.set(name, group);
		}
	}
	const rows = [...groups].map(([name, group]) => ({
		gzip: full - gzipWithout(files, (span) => span.commit !== undefined && groupOf(span) === name),
		name,
		raw: group.raw,
		sources: group.sources,
	}));
	print(`  groups of lines since the baseline, by the gzip size they add`);
	for (const row of rows.toSorted((a, b) => b.gzip - a.gzip)) {
		const top = [...row.sources].toSorted((a, b) => b[1] - a[1]).slice(0, 3);
		print(
			`    ${format(row.raw).padStart(9)} ${format(row.gzip).padStart(8)}  ${row.name}: ${top.map(([source, bytes]) => `${path.posix.basename(source)} ${format(bytes)}`).join(', ')}`,
		);
	}
}

function reportCommits(files, subjects) {
	const bytes = new Map();
	for (const file of files) {
		for (const span of file.spans) {
			if (span.commit !== undefined)
				bytes.set(span.commit, (bytes.get(span.commit) ?? 0) + span.bytes);
		}
	}
	print('\ncommits since the baseline by the raw bytes of their lines in the main bundle');
	for (const [commit, raw] of [...bytes].toSorted((a, b) => b[1] - a[1])) {
		print(
			`  ${format(raw).padStart(9)}  ${commit.slice(0, 9)} ${classOf(commit).padEnd(7)} ${subjects.get(commit) ?? ''}`,
		);
	}
}

const outDirectory = mkdtempSync(path.join(tmpdir(), 'orchbee-main-bundle-'));
try {
	await build();
	const files = mainBundle();
	for (const file of files) file.spans = spansOf(file);
	const commits = attributeLines(files);
	for (const kind of ['script', 'stylesheet'])
		report(
			files.filter((file) => file.kind === kind),
			kind,
		);
	reportCommits(files, commits);
} finally {
	rmSync(outDirectory, { force: true, recursive: true });
}
