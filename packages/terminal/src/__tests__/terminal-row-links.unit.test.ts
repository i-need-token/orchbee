import { RowPromptClass, SemanticContent } from '@orchbee/terminal-protocol';
import { describe, expect, it } from 'vitest';

import type {
	TerminalBufferCellMapping,
	TerminalBufferRenderCell,
	TerminalBufferRow,
} from '../buffer-rows';
import {
	detectTerminalRowLinks,
	detectTerminalRowLinksAround,
	isPermittedExternalTerminalTarget,
} from '../terminal-row-links';

describe('source-neutral terminal row links', () => {
	it('gives an overlapping OSC 8 target precedence over plain URL detection', () => {
		const rows = [row(4n, 'https://plain.example', 'https://explicit.example')];
		const links = detectTerminalRowLinks(rows);

		expect(links).toHaveLength(1);
		expect(links[0]?.target).toEqual({ kind: 'url', url: 'https://explicit.example' });
		expect(isPermittedExternalTerminalTarget(links[0] ?? unreachableLink())).toBe(true);
	});

	it('detects one URL across a soft wrap using absolute row coordinates', () => {
		const links = detectTerminalRowLinks([
			row(8n, 'https://example.', null, true),
			row(9n, 'com/path', null, false, true),
		]);

		expect(links).toEqual([
			expect.objectContaining({
				range: { end: { x: 7, y: 9 }, start: { x: 0, y: 8 } },
				target: { kind: 'url', url: 'https://example.com/path' },
			}),
		]);
	});

	it('auto-detects only the approved external URL schemes', () => {
		const links = detectTerminalRowLinks([
			row(
				10n,
				[
					'http://http.example',
					'https://https.example',
					'mailto:terminal@orchbee.dev',
					'ftp://ftp.example',
					'ssh://ssh.example',
					'tel:+15551234567',
				].join(' '),
			),
		]);

		expect(
			links
				.filter((link) => link.target?.kind === 'url')
				.map((link) => (link.target?.kind === 'url' ? link.target.url : 'unreachable')),
		).toEqual(['http://http.example', 'https://https.example', 'mailto:terminal@orchbee.dev']);
		expect(
			links.every((link) => link.target?.kind !== 'url' || isPermittedExternalTerminalTarget(link)),
		).toBe(true);
	});

	it('reads the text under a hyperlink whose address it does not open', () => {
		const links = detectTerminalRowLinks(
			[row(11n, 'src/a.ts:7', 'vscode://file/w/src/a.ts:7')],
			'/w',
		);

		expect(links).toEqual([
			expect.objectContaining({
				target: { kind: 'file', line: 7, path: '/w/src/a.ts' },
				text: 'src/a.ts:7',
			}),
		]);
	});

	it('keeps detected paths inactive under the external-navigation policy', () => {
		const links = detectTerminalRowLinks([row(2n, './src/index.ts:12:4')], '/workspace');
		const file = links.find((link) => link.target?.kind === 'file');

		expect(file?.target).toEqual({
			column: 4,
			kind: 'file',
			line: 12,
			path: '/workspace/src/index.ts',
		});
		expect(isPermittedExternalTerminalTarget(file ?? unreachableLink())).toBe(false);
	});

	it('detects a bare filename with a common extension', () => {
		const links = detectTerminalRowLinks([row(3n, 'README.md')], '/workspace');

		expect(links).toEqual([
			expect.objectContaining({
				target: { kind: 'file', path: '/workspace/README.md' },
				text: 'README.md',
			}),
		]);
	});

	it('keeps the leading dot in both the clickable span and the file opened from a listing', () => {
		const prefix = '-a---    8/20/2026    03:15    389 ';
		const links = detectTerminalRowLinks(
			[
				row(2n, 'd----    10/27/2026    17:51        .github'),
				row(3n, prefix + '.gitleaks.toml'),
				row(4n, '.gitignore .env ".mcp.json:12:3"'),
			],
			'file://WINMINI/C:/code/repo',
		);

		expect(links[0]?.range.start).toEqual({ x: prefix.length, y: 3 });
		expect(links.map((link) => link.target)).toEqual([
			{ kind: 'file', path: 'C:/code/repo/.gitleaks.toml' },
			{ kind: 'file', path: 'C:/code/repo/.gitignore' },
			{ kind: 'file', path: 'C:/code/repo/.env' },
			{ kind: 'file', path: 'C:/code/repo/.mcp.json', line: 12, column: 3 },
		]);
	});

	// Shells name their machine in OSC 7: bash and zsh always, Windows prompts often.
	it('resolves a relative path from the directory a shell reports with its machine name', () => {
		const pathFrom = (currentDirectory: string) =>
			detectTerminalRowLinks([row(3n, String.raw`src\main.ts:4`)], currentDirectory).map((link) =>
				link.target?.kind === 'file' ? link.target.path : 'unreachable',
			);

		expect(pathFrom('file://WINMINI/C:/Users/me/My%20Project')).toEqual([
			'C:/Users/me/My Project/src/main.ts',
		]);
		expect(pathFrom('file://build-host/home/me/project')).toEqual(['/home/me/project/src/main.ts']);
	});

	// `ls --hyperlink` names its machine in every file address it links.
	it("takes a linked file address's machine for the terminal's own", () => {
		const targetOf = (hyperlink: string) =>
			detectTerminalRowLinks([row(6n, 'listed', hyperlink)]).map((link) => link.target);

		expect(targetOf('file://WINMINI/C:/Users/me/My%20Project/README.md')).toEqual([
			{ kind: 'file', path: 'C:/Users/me/My Project/README.md' },
		]);
		expect(targetOf('file://build-host/home/me/notes.txt')).toEqual([
			{ kind: 'file', path: '/home/me/notes.txt' },
		]);
	});

	// Claude Code links a file its reply names in Markdown by the path the reply wrote.
	it('opens the file a hyperlink names by its path, at the line the address names', () => {
		const targetOf = (hyperlink: string) =>
			detectTerminalRowLinks([row(6n, 'the rounding', hyperlink)], 'C:/w').map(
				(link) => link.target,
			);

		expect(targetOf('src/lib/a.js#L27')).toEqual([
			{ kind: 'file', line: 27, path: 'C:/w/src/lib/a.js' },
		]);
		expect(targetOf('a.js:27:3')).toEqual([
			{ column: 3, kind: 'file', line: 27, path: 'C:/w/a.js' },
		]);
		expect(targetOf('C:/demo/my%20src/a.js')).toEqual([
			{ kind: 'file', path: 'C:/demo/my src/a.js' },
		]);
		expect(targetOf('file:///C:/demo/a.js#L27')).toEqual([
			{ kind: 'file', line: 27, path: 'C:/demo/a.js' },
		]);
		expect(targetOf('//example.com/a.js')).toEqual([]);
	});

	it('keeps adjacent bare and nested file paths as separate targets', () => {
		const links = detectTerminalRowLinks([
			row(3n, 'https://orchbee.dev README.md src/main.ts:42:7 deadbee'),
		]);

		expect(links.map((link) => link.target)).toEqual([
			{ kind: 'url', url: 'https://orchbee.dev' },
			{ kind: 'file', path: 'README.md' },
			{ column: 7, kind: 'file', line: 42, path: 'src/main.ts' },
		]);
	});

	it('detects quoted and unquoted image paths containing spaces', () => {
		const links = detectTerminalRowLinks(
			[
				row(
					3n,
					`'/tmp/Agent Screens/final image.png' ./art/reference image.webp "../shots/draft image.jpg"`,
				),
			],
			'/workspace/project',
		);

		expect(
			links
				.filter((link) => link.target?.kind === 'file')
				.map((link) => (link.target?.kind === 'file' ? link.target.path : 'unreachable')),
		).toEqual([
			'/tmp/Agent Screens/final image.png',
			'/workspace/project/art/reference image.webp',
			'/workspace/shots/draft image.jpg',
		]);
	});

	it('decodes shell-escaped spaces before resolving a relative path', () => {
		const links = detectTerminalRowLinks(
			[row(3n, String.raw`./art/final\ image.jpeg:9:2`)],
			'/workspace',
		);
		const file = links.find((link) => link.target?.kind === 'file');

		expect(file).toEqual(
			expect.objectContaining({
				target: {
					column: 2,
					kind: 'file',
					line: 9,
					path: '/workspace/art/final image.jpeg',
				},
				text: String.raw`./art/final\ image.jpeg:9:2`,
			}),
		);
	});

	it('detects quoted, ordinary, and shell-escaped directory paths', () => {
		const links = detectTerminalRowLinks(
			[row(3n, String.raw`'/tmp/Agent Screens' ./build/output /tmp/Agent\ Screens`)],
			'/workspace',
		);

		expect(links.map((link) => link.target)).toEqual([
			{ kind: 'file', path: '/tmp/Agent Screens' },
			{ kind: 'file', path: '/workspace/build/output' },
			{ kind: 'file', path: '/tmp/Agent Screens' },
		]);
	});

	it('ends an unquoted path at the words after it, unless its names contain spaces', () => {
		const pathsIn = (text: string) =>
			detectTerminalRowLinks([row(3n, text)], '/w').map((link) =>
				link.target?.kind === 'file' ? [link.text, link.target.path] : 'unreachable',
			);

		expect(pathsIn('Compiled src/main.ts in 1.2s')[0]).toEqual(['src/main.ts', '/w/src/main.ts']);
		expect(pathsIn('see ./a.ts and README.md')).toEqual([
			['./a.ts', '/w/a.ts'],
			['README.md', '/w/README.md'],
		]);
		expect(pathsIn('./logs/run.log for details.md')).toEqual([
			['./logs/run.log', '/w/logs/run.log'],
			['details.md', '/w/details.md'],
		]);
		expect(pathsIn('/Users/me/Desktop/Screenshot 2026-08-29 at 10.00.00.png')).toEqual([
			[
				'/Users/me/Desktop/Screenshot 2026-08-29 at 10.00.00.png',
				'/Users/me/Desktop/Screenshot 2026-08-29 at 10.00.00.png',
			],
		]);
		expect(pathsIn(String.raw`C:\Users\John Smith\Pictures\My Photo.png`)).toEqual([
			[
				String.raw`C:\Users\John Smith\Pictures\My Photo.png`,
				'C:/Users/John Smith/Pictures/My Photo.png',
			],
		]);
		expect(pathsIn(String.raw`My\ Docs/a.md`)).toEqual([
			[String.raw`My\ Docs/a.md`, '/w/My Docs/a.md'],
		]);
	});

	// The files service opens no network path, and a link must never overlap another.
	it('offers no link inside a Windows network path', () => {
		expect(
			detectTerminalRowLinks([row(3n, String.raw`open \\server\share\f.txt now`)], '/w'),
		).toEqual([]);
	});

	it('extracts line and column suffixes placed inside or after path quotes', () => {
		const links = detectTerminalRowLinks(
			[row(4n, `"./art/final image.png:12:3" '/tmp/other image.jpg':9:2`)],
			'/workspace',
		);

		expect(links.map((link) => link.target)).toEqual([
			{ column: 3, kind: 'file', line: 12, path: '/workspace/art/final image.png' },
			{ column: 2, kind: 'file', line: 9, path: '/tmp/other image.jpg' },
		]);
	});

	it('reads the line and column that compilers and GitHub write after a path', () => {
		const linkIn = (text: string) =>
			detectTerminalRowLinks([row(4n, text)], '/w')
				.map(({ target, text: linked }) =>
					target?.kind === 'file' ? [linked, target.line, target.column] : 'unreachable',
				)
				.at(0);

		expect(linkIn('src/a.ts(12,5): error TS2554')).toEqual(['src/a.ts(12,5)', 12, 5]);
		expect(linkIn('Main.cs(17,20-23): warning')).toEqual(['Main.cs(17,20-23)', 17, 20]);
		expect(linkIn('Main.cs(17, 20, 18, 4).')).toEqual(['Main.cs(17, 20, 18, 4)', 17, 20]);
		expect(linkIn('> /tmp/x.py(3)main()')).toEqual(['/tmp/x.py(3)', 3, undefined]);
		expect(linkIn('see src/a.ts#L10C2-L20')).toEqual(['src/a.ts#L10C2-L20', 10, 2]);
		expect(linkIn(String.raw`C:\My Code\a.ts(12,5): error`)).toEqual([
			String.raw`C:\My Code\a.ts(12,5)`,
			12,
			5,
		]);
		expect(linkIn(`"my src/a.ts(12,5)"`)).toEqual([`"my src/a.ts(12,5)"`, 12, 5]);
		expect(linkIn(`'my src/a.ts'#L10`)).toEqual([`'my src/a.ts'#L10`, 10, undefined]);
		// A copy's number and a heading's name are no lines.
		expect(linkIn('src/report(1).txt')).toEqual(['src/report', undefined, undefined]);
		expect(linkIn('docs/a.md#L10n')).toEqual(['docs/a.md', undefined, undefined]);
	});

	it('keeps the brackets of an address in pairs and leaves out one around it', () => {
		const urlsIn = (text: string) =>
			detectTerminalRowLinks([row(4n, text)]).map((link) => link.text);

		expect(urlsIn('(see https://a.example/path_(foo)).')).toEqual(['https://a.example/path_(foo)']);
		expect(urlsIn('[a](https://a.example/b), https://a.example/?x[0]=1')).toEqual([
			'https://a.example/b',
			'https://a.example/?x[0]=1',
		]);
		expect(urlsIn('https://a.example/b(c')).toEqual(['https://a.example/b']);
	});

	it('takes an address with a host in any script, and no words after an ASCII one', () => {
		const targetsIn = (text: string) =>
			detectTerminalRowLinks([row(4n, text)]).map((link) => link.target);

		expect(targetsIn('打开 https://例子.测试/路径，然后')).toEqual([
			{ kind: 'url', url: 'https://例子.测试/路径' },
		]);
		expect(targetsIn('https://bücher.example/straße')).toEqual([
			{ kind: 'url', url: 'https://bücher.example/straße' },
		]);
		expect(targetsIn('https://a.example查看')).toEqual([{ kind: 'url', url: 'https://a.example' }]);
	});

	it('covers both cells of a wide last character', () => {
		const rangeOf = (text: string, hyperlink: string | null = null) =>
			detectTerminalRowLinks([row(4n, text, hyperlink)], '/w').map((link) => link.range);
		const range = [{ end: { x: 7, y: 4 }, start: { x: 0, y: 4 } }];

		expect(rangeOf('docs/文')).toEqual([{ end: { x: 6, y: 4 }, start: { x: 0, y: 4 } }]);
		expect(rangeOf('点这里看', 'https://a.example')).toEqual(range);
	});

	it('classifies an explicit local file URL as a decoded file target', () => {
		const links = detectTerminalRowLinks([
			row(5n, 'generated preview', 'file:///tmp/agent%20shots/result.PNG'),
		]);

		expect(links).toEqual([
			expect.objectContaining({
				target: { kind: 'file', path: '/tmp/agent shots/result.PNG' },
			}),
		]);
	});

	// Overlapping quantifiers once took 23 s on 4,000 characters of `a/a/…` and minutes on longer
	// rows, all on the window's main thread. A logical line can reach about 260,000 characters.
	it('detects links in time linear in the length of the text', () => {
		const length = 240_000;
		const shapes = [
			'a/'.repeat(length / 2),
			'a'.repeat(length),
			'/a ' + 'b '.repeat(length / 2),
			String.raw`a\ `.repeat(length / 3),
			'a.ts(1'.repeat(length / 6),
			'a.ts(' + '1'.repeat(length),
			'https://a('.repeat(length / 10),
			'https://a(' + '(a)'.repeat(length / 3),
			'https://' + 'a.'.repeat(length / 2),
			'https://a' + '文'.repeat(length),
		];
		for (const text of shapes) {
			const started = performance.now();
			detectTerminalRowLinks(wrappedRows(text, 200));
			expect(performance.now() - started).toBeLessThan(3000);
		}
	});

	it('scans a long logical line only around the hovered row', () => {
		const filler = 'x'.repeat(199) + ' ';
		const texts = Array.from({ length: 200 }, () => filler);
		texts[100] = 'see src/near.ts' + ' '.repeat(185);
		texts[20] = 'src/far.ts' + ' '.repeat(190);
		const rows = texts.map((text, index) => row(BigInt(index), text, null, index < 199, index > 0));

		const around = detectTerminalRowLinksAround(rows, 100n, '/w');

		expect(around?.links.map((link) => link.target)).toEqual([
			{ kind: 'file', path: '/w/src/near.ts' },
		]);
		expect(around?.startRow).toBeGreaterThan(20n);
		expect(around?.startRow).toBeLessThanOrEqual(100n);
		expect(around?.endRow).toBeGreaterThanOrEqual(100n);
		expect(around?.endRow).toBeLessThan(199n);
		// A short line is scanned whole, as before.
		expect(detectTerminalRowLinksAround(rows.slice(15, 25), 16n)).toMatchObject({
			endRow: 24n,
			startRow: 15n,
		});
	});

	it('maps URLs in implicit narrow ASCII rows', () => {
		const text = 'https://example.com/path';
		const links = detectTerminalRowLinks([
			{
				cells: null,
				identityAscii: true,
				index: 12n,
				mappings: [],
				promptClass: RowPromptClass.none,
				text,
				wrap: false,
				wrapContinuation: false,
			},
		]);

		expect(links).toEqual([
			expect.objectContaining({
				range: { end: { x: text.length - 1, y: 12 }, start: { x: 0, y: 12 } },
				target: { kind: 'url', url: text },
			}),
		]);
	});
});

function row(
	index: bigint,
	text: string,
	hyperlink: string | null = null,
	wrap = false,
	wrapContinuation = false,
): TerminalBufferRow {
	const cells: TerminalBufferRenderCell[] = [];
	const mappings: TerminalBufferCellMapping[] = [];
	let column = 0;
	for (const [offset, grapheme] of Array.from(text).entries()) {
		const width = /\p{Script=Han}/u.test(grapheme) ? 2 : 1;
		cells.push({ column, grapheme, hyperlink, semanticContent: SemanticContent.output, width });
		mappings.push({ byteOffset: offset, column, utf16Offset: offset, width });
		column += width;
	}
	return {
		cells,
		index,
		mappings,
		promptClass: RowPromptClass.none,
		text,
		wrap,
		wrapContinuation,
	};
}

function wrappedRows(text: string, columns: number): TerminalBufferRow[] {
	const rows: TerminalBufferRow[] = [];
	for (let start = 0; start < text.length; start += columns) {
		const index = start / columns;
		rows.push(
			row(
				BigInt(index),
				text.slice(start, start + columns),
				null,
				start + columns < text.length,
				index > 0,
			),
		);
	}
	return rows;
}

function unreachableLink(): never {
	throw new Error('Expected a detected link');
}
