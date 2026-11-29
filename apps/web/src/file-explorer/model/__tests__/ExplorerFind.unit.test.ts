import { describe, expect, it } from 'vitest';

import {
	type FileFindResult,
	type FileResult,
	type FileSearchPort,
	MemoryFileSessionPort,
} from '../../../file-session';
import type { VirtualTreeFindMode, VirtualTreeRow } from '../../../virtual-tree';
import { ExplorerFind } from '../ExplorerFind';
import { ExplorerTree } from '../ExplorerTree';
import { ExplorerViewMemory } from '../ExplorerViewMemory';
import type { ExplorerItem } from '../explorer-item';

const WORKSPACE = 'workspace';
const WARNING = 'subset';
/** The root's files, relative to it, as the Workspace's machine holds them. */
const FILES: readonly string[] = [
	'README.md',
	'docs/buttons.md',
	'node_modules/button/index.js',
	'src/app/Button.tsx',
	'src/app/button-group/index.ts',
	'src/app/other.ts',
	'src/lib/util.ts',
];

/** A glob of the backend's file lists as a regular expression over a relative path, with case. */
function globExpression(glob: string): RegExp {
	let source = '';
	for (let index = 0; index < glob.length; index += 1) {
		const character = glob.charAt(index);
		if (glob.startsWith('**/', index)) {
			source += '(?:.*/)?';
			index += 2;
		} else if (glob.startsWith('/**', index) && index + 3 === glob.length) {
			source += '/.*';
			index += 2;
		} else if (character === '*') {
			source += '[^/]*';
		} else if (character === '?') {
			source += '[^/]';
		} else if (character === '[') {
			const end = glob.indexOf(']', index + 2);
			source += `[${glob.slice(index + 1, end).replaceAll('\\', '\\\\')}]`;
			index = end;
		} else {
			source += character.replace(/[$()+.\\^{|}]/u, '\\$&');
		}
	}
	return new RegExp(`^${source}$`, 'u');
}

/**
 * File lists over `files`, which hold the files their includes match and their excludes leave, by
 * any folder above them too, as rg lists them; `hold` makes each find wait until it is dropped.
 */
function searchOver(
	files: readonly string[],
	hold = false,
): { readonly lists: () => number; readonly search: FileSearchPort } {
	let open = 0;
	const search: FileSearchPort = {
		list: (query) => {
			open += 1;
			let closed = false;
			const includes = query.includes.map(globExpression);
			const excludes = query.excludes.map(globExpression);
			const listed = files.filter((file) => {
				const segments = file.split('/');
				const excluded = segments.some((_, end) =>
					excludes.some((exclude) => exclude.test(segments.slice(0, end + 1).join('/'))),
				);
				return !excluded && includes.some((include) => include.test(file));
			});
			return {
				close: () => {
					if (!closed) open -= 1;
					closed = true;
				},
				find: (_pattern, maximum, signal): Promise<FileResult<FileFindResult>> => {
					const answer: FileResult<FileFindResult> = {
						kind: 'ok',
						value: {
							limitHit: listed.length > maximum,
							results: listed.slice(0, maximum).map((file) => ({
								descriptionMatches: [],
								labelMatches: [],
								path: `/w/${file}`,
								score: 0,
							})),
							truncated: false,
						},
					};
					if (!hold) return Promise.resolve(answer);
					return new Promise((resolve) => {
						signal.addEventListener('abort', () => {
							resolve({ error: { code: 'cancelled' }, kind: 'error' });
						});
					});
				},
			};
		},
		statTyped: () => Promise.reject(new Error('Explorer find states no path.')),
		text: () => Promise.reject(new Error('Explorer find searches no text.')),
	};
	return { lists: () => open, search };
}

async function settle(): Promise<void> {
	for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
}

async function explorer(search: FileSearchPort): Promise<{
	readonly find: ExplorerFind;
	/** The folders the tree listed, in order. */
	readonly listed: string[];
	readonly tree: ExplorerTree;
	readonly shown: () => readonly VirtualTreeRow<string, ExplorerItem>[];
}> {
	const port = new MemoryFileSessionPort();
	for (const file of FILES) port.writeFile(`/w/${file}`, file);
	port.setRoot(WORKSPACE, '/w');
	const session = port.open(WORKSPACE);
	const listed: string[] = [];
	const tree = new ExplorerTree({
		locale: 'en-US',
		memory: new ExplorerViewMemory(null),
		reportUnreadable: () => undefined,
		session: {
			...session,
			tree: {
				...session.tree,
				list: (request, signal) => {
					if (request.cursor === undefined) listed.push(request.path);
					return session.tree.list(request, signal);
				},
			},
		},
	});
	await settle();
	const { state } = tree;
	if (state.kind !== 'tree') throw new Error(`The Explorer shows ${state.kind}.`);
	const { model, root, rules } = state;
	const find = new ExplorerFind({ model, root, rules, search, tree, warning: () => WARNING });
	const shown = (): readonly VirtualTreeRow<string, ExplorerItem>[] =>
		Array.from({ length: model.rowCount }, (_, index) => model.rowAt(index));
	return { find, listed, shown, tree };
}

function options(mode: VirtualTreeFindMode, matchType: 'contiguous' | 'fuzzy' = 'fuzzy') {
	return { matchType, mode } as const;
}

describe('ExplorerFind', () => {
	it('finds names in either case in folders never listed, and counts them below each folder', async () => {
		const { lists, search } = searchOver(FILES);
		const { find, shown, tree } = await explorer(search);
		const signal = new AbortController().signal;

		const result = await find.find('BUTTON', options('highlight'), signal);

		// Button.tsx and buttons.md by their names, button-group above the index.ts listed below it,
		// and nothing that `files.exclude` and `search.exclude` leave out.
		expect(result?.matchCount).toBe(3);
		expect(result?.warning).toBeUndefined();
		expect(find.matchesBelow('/w/src')).toBe(2);
		expect(find.matchesBelow('/w/src/app')).toBe(2);
		expect(find.matchesBelow('/w/docs')).toBe(1);
		expect(
			shown()
				.filter((row) => result?.isMatch(row))
				.map((row) => row.key),
		).toEqual(['/w/docs', '/w/src']);
		expect((await find.find('btn', options('highlight', 'contiguous'), signal))?.matchCount).toBe(
			0,
		);
		expect(lists()).toBe(0);
		find.dispose();
		tree.dispose();
	});

	it('says that its matches are a subset once a file list reached its limit', async () => {
		const many = Array.from({ length: 513 }, (_, index) => `many/file-${index}.txt`);
		const { search } = searchOver(many);
		const { find, tree } = await explorer(search);

		const result = await find.find('file', options('highlight'), new AbortController().signal);

		expect(result?.matchCount).toBe(512);
		expect(result?.warning).toBe(WARNING);
		find.dispose();
		tree.dispose();
	});

	it('closes its file list when the pattern goes before it answers', async () => {
		const { lists, search } = searchOver(FILES, true);
		const { find, tree } = await explorer(search);
		const controller = new AbortController();

		const found = find.find('button', options('highlight'), controller.signal);
		await settle();
		expect(lists()).toBe(1);
		controller.abort();

		expect(await found).toBeUndefined();
		expect(lists()).toBe(0);
		find.dispose();
		tree.dispose();
	});

	it('shows only what a filtering find found, and the view from before once it ends', async () => {
		const { search } = searchOver(FILES);
		const { find, listed, shown, tree } = await explorer(search);
		const model = tree.state.kind === 'tree' ? tree.state.model : null;
		await model?.expand('/w/src');
		const before = shown().map((row) => row.key);
		listed.length = 0;

		await find.find('button', options('filter'), new AbortController().signal);
		await settle();

		// The folders never listed hold what the find found in them without being listed.
		expect(listed).toEqual([]);
		expect(tree.filtering).toBe(true);
		expect(
			shown()
				.filter((row) => find.isVisible(row))
				.map((row) => row.key),
		).toEqual([
			'/w/docs',
			'/w/docs/buttons.md',
			'/w/src',
			'/w/src/app',
			'/w/src/app/button-group',
			'/w/src/app/Button.tsx',
		]);

		await find.endSession();
		await settle();

		expect(tree.filtering).toBe(false);
		expect(shown().map((row) => row.key)).toEqual(before);
		// A folder that held only what the find found lists its own children again.
		await model?.expand('/w/src/app');
		expect(shown().map((row) => row.key)).toContain('/w/src/app/other.ts');
		find.dispose();
		tree.dispose();
	});
});
