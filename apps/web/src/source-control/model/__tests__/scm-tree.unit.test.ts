import { describe, expect, it } from 'vitest';

import type { GitStatusEntry } from '../../../file-session';
import { VirtualTreeModel, type VirtualTreeRow } from '../../../virtual-tree';
import { scmResourceGroups } from '../scm-resource';
import { SCM_TREE_INPUT, scmTreeSource, type ScmTreeItem, type ScmTreeSnapshot } from '../scm-tree';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const OPTIONS: ScmTreeSnapshot['options'] = {
	compareNames: (one, other) => collator.compare(one, other) || (one < other ? -1 : 1),
	mode: 'list',
	separator: '/',
	sortKey: 'path',
	statusText: (status) => status,
};

const entry = (xy: string, path: string): GitStatusEntry => ({
	original: null,
	path,
	submodule: false,
	x: xy.charAt(0),
	y: xy.charAt(1),
});

const repository = (
	path: string,
	entries: readonly GitStatusEntry[],
	button = false,
): ScmTreeSnapshot['repositories'][number] => ({
	button,
	groups: scmResourceGroups(entries),
	inputHeight: 24,
	repository: path,
});

function label(item: ScmTreeItem): string {
	switch (item.kind) {
		case 'workspace':
			return 'workspace';
		case 'repository':
			return `repo ${item.repository}`;
		case 'input':
		case 'button':
			return item.kind;
		case 'group':
			return `group ${item.group}`;
		case 'folder':
			return `folder ${item.names.join('/')}`;
		case 'resource':
			return `file ${item.name}`;
	}
}

/** Every row, expanded. */
async function expandedRows(
	repositories: ScmTreeSnapshot['repositories'],
	options: Partial<ScmTreeSnapshot['options']> = {},
): Promise<VirtualTreeRow<string, ScmTreeItem>[]> {
	const source = scmTreeSource(() => ({ options: { ...OPTIONS, ...options }, repositories }));
	const model = new VirtualTreeModel({
		expandedByDefault: () => true,
		input: SCM_TREE_INPUT,
		source,
	});
	await model.refresh(null);
	return Array.from({ length: model.rowCount }, (_, index) => model.rowAt(index));
}

/** Every row, expanded, indented by depth. */
async function rows(
	repositories: ScmTreeSnapshot['repositories'],
	options: Partial<ScmTreeSnapshot['options']> = {},
): Promise<string[]> {
	return (await expandedRows(repositories, options)).map(
		(row) => `${'  '.repeat(row.depth - 1)}${label(row.element)}`,
	);
}

/** A lone repository's rows, expanded, indented by depth below the row that names it, if any. */
async function ownRows(
	lone: ScmTreeSnapshot['repositories'][number],
	options: Partial<ScmTreeSnapshot['options']> = {},
): Promise<string[]> {
	const own = (await expandedRows([lone], options)).filter(
		({ element }) => element.kind !== 'repository',
	);
	const top = Math.min(...own.map(({ depth }) => depth));
	return own.map((row) => `${'  '.repeat(row.depth - top)}${label(row.element)}`);
}

const CHANGES = repository('/repo', [
	entry('.M', '/repo/src/b10.ts'),
	entry('??', '/repo/src/b9.ts'),
	entry('.D', '/repo/A.md'),
	entry('.M', '/repo/src/deep/one/two/c.ts'),
	entry('.M', '/repo/z.md'),
]);

describe('scmTreeSource', () => {
	it("lists rows by path, a folder's own files before its subfolders', names numerically", async () => {
		expect(await ownRows(CHANGES)).toEqual([
			'input',
			'group workingTree',
			'  file A.md',
			'  file z.md',
			'  file b9.ts',
			'  file b10.ts',
			'  file c.ts',
		]);
	});

	it('lists rows by name or by status text when asked', async () => {
		expect(await ownRows(CHANGES, { sortKey: 'name' })).toEqual([
			'input',
			'group workingTree',
			'  file A.md',
			'  file b9.ts',
			'  file b10.ts',
			'  file c.ts',
			'  file z.md',
		]);
		expect(await ownRows(CHANGES, { sortKey: 'status' })).toEqual([
			'input',
			'group workingTree',
			'  file A.md',
			'  file z.md',
			'  file b10.ts',
			'  file c.ts',
			'  file b9.ts',
		]);
	});

	it('nests a tree with folders first and merges single-folder chains', async () => {
		expect(await ownRows(CHANGES, { mode: 'tree' })).toEqual([
			'input',
			'group workingTree',
			'  folder src',
			'    folder deep/one/two',
			'      file c.ts',
			'    file b9.ts',
			'    file b10.ts',
			'  file A.md',
			'  file z.md',
		]);
	});

	it('shows a path staged and changed once in each group', async () => {
		expect(await ownRows(repository('/repo', [entry('MM', '/repo/both.ts')]))).toEqual([
			'input',
			'group index',
			'  file both.ts',
			'group workingTree',
			'  file both.ts',
		]);
	});

	it('keeps an empty Changes for one repository without a button and drops the groups of an unchanged one otherwise', async () => {
		expect(await ownRows(repository('/repo', []))).toEqual(['input', 'group workingTree']);
		expect(await ownRows(repository('/repo', [], true))).toEqual(['input', 'button']);
		expect(await ownRows(repository('/repo', [entry('.M', '/repo/a.ts')], true))).toEqual([
			'input',
			'button',
			'group workingTree',
			'  file a.ts',
		]);
		expect(
			await rows([repository('/a', []), repository('/b', [entry('M.', '/b/staged.ts')])]),
		).toEqual([
			'repo /a',
			'  input',
			'repo /b',
			'  input',
			'  group index',
			'    file staged.ts',
			'  group workingTree',
		]);
	});

	it('splits Windows paths at the Worker separator', async () => {
		const shown = await expandedRows(
			[repository('C:\\repo', [entry('.M', 'C:\\repo\\src\\a.ts')])],
			{ mode: 'tree', separator: '\\' },
		);
		expect(shown.find(({ element }) => element.kind === 'folder')?.element).toMatchObject({
			kind: 'folder',
			names: ['src'],
			path: 'C:\\repo\\src',
		});
	});
});
