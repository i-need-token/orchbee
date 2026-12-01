import { describe, expect, it } from 'vitest';

import { fileTabPath, type FileTab } from '../../../file-overlay';
import type { VirtualTreeMenuGroup } from '../../../virtual-tree';
import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import { createFileTabMenuHarness, WORKSPACE_ID } from './file-tab-menu-harness';
import { compareVSCodeMenuItems, expectedGroups, type VSCodeContext } from './vscode-menus';
import {
	VSCODE_OPEN_EDITORS_CONTEXT,
	type VSCodeOpenEditorsMenuKey,
} from './vscode-open-editors-menu';

const CHOSEN = { kind: 'file', resource: { key: '/chosen.ts', path: '/chosen.ts' } } as const;

/** What the rows of the list show: one of each kind VS Code's conditions tell apart. */
const KINDS = ['file', 'image', 'preview', 'untitled', 'version'] as const;

type RowKind = (typeof KINDS)[number];

function inputOf(kind: RowKind, index: number): FileTab['input'] {
	const path = `/file-${String(index)}.${kind === 'image' ? 'png' : 'ts'}`;
	const resource = { key: path, path };
	switch (kind) {
		case 'file':
		case 'image':
			return { kind: 'file', resource };
		case 'preview':
			return { kind: 'markdown-preview', locked: true, resource };
		case 'untitled':
			return { kind: 'untitled', name: `Untitled-${String(index)}` };
		case 'version':
			return {
				kind: 'change',
				left: null,
				right: { kind: 'git', ref: 'HEAD', repository: '/', resource },
				title: path,
			};
	}
}

/** What VS Code's menu knows of the row it is for. */
interface RowFacts {
	/** Whether the window has a file to compare others with. */
	readonly chosen: boolean;
	readonly dirty: boolean;
	readonly kind: RowKind;
	/** The kinds of the rows selected with it. */
	readonly others: readonly RowKind[];
}

function contextOf({
	chosen,
	dirty,
	kind,
	others,
}: RowFacts): VSCodeContext<VSCodeOpenEditorsMenuKey> {
	const isFileOrUntitled = (each: RowKind) =>
		each === 'file' || each === 'image' || each === 'untitled';
	return (key) => {
		switch (key) {
			// VS Code asks this of the active editor, whichever row the menu is for.
			case 'activeEditorAvailableEditorIds':
				return kind === 'file' || kind === 'image';
			case 'autoSaveAfterShortDelayContext':
			case 'groupFocusedInOpenEditors':
				return false;
			case 'dirtyEditorFocusedInOpenEditors':
				return dirty;
			case 'isFileSystemResource':
				return kind === 'file' || kind === 'image' || kind === 'version';
			// The list selects its rows alone, so a row of two selected ones is one of them.
			case 'listDoubleSelection':
				return others.length === 1;
			case 'openEditorsSelectedFileOrUntitled':
				return [kind, ...others].every(isFileOrUntitled);
			case 'readonlyEditorFocusedInOpenEditors':
				return kind === 'image' || kind === 'preview' || kind === 'version';
			case 'resourceScheme':
				if (kind === 'untitled') return 'untitled';
				if (kind === 'preview') return 'webview-panel';
				return kind === 'version' ? 'git' : 'file';
			case 'resourceSelectedForCompare':
				return chosen;
			case 'resourceSet':
				return true;
		}
	};
}

function shownGroups(groups: readonly VirtualTreeMenuGroup[]) {
	return groups.map((group) =>
		group.map(({ disabled, id, label }) => ({ action: id, disabled, label })),
	);
}

describe('the menu of Open Editors', () => {
	it('keeps the VS Code menu data in VS Code’s menu order', () => {
		expect([...VSCODE_OPEN_EDITORS_CONTEXT].sort(compareVSCodeMenuItems)).toEqual(
			VSCODE_OPEN_EDITORS_CONTEXT,
		);
	});

	it('shows VS Code’s menu for every row: its items, groups, titles and greyed items', () => {
		const mismatches: string[] = [];
		// Close Others has nothing to close on a row that is the only one, where Orchbee greys it.
		for (let mask = 0; mask < KINDS.length ** 3 * 2 ** 3; mask += 1) {
			const dirtyMask = Math.floor(mask / KINDS.length ** 3);
			const harness = createFileTabMenuHarness();
			const { store } = harness;
			const kinds = [0, 1, 2].map(
				(index) => KINDS[Math.floor(mask / KINDS.length ** index) % KINDS.length] ?? 'file',
			);
			for (const [index, kind] of kinds.entries()) {
				store.dispatch({ input: inputOf(kind, index), preview: false, type: 'file-opened' });
			}
			const { tabs } = store.state.getState().tabs;
			for (const [index, { id }] of tabs.entries()) {
				const canBeDirty = kinds[index] === 'file' || kinds[index] === 'untitled';
				if (canBeDirty && (dirtyMask & (1 << index)) !== 0) {
					store.dispatch({ id, type: 'unsaved-changed', unsaved: true });
				}
			}
			for (const chosen of [false, true]) {
				if (chosen) harness.comparisons.choose(WORKSPACE_ID, { side: CHOSEN });
				const [row, ...rest] = store.state.getState().tabs.tabs;
				const [kind = 'file', ...restKinds] = kinds;
				if (row === undefined) continue;
				for (let selected = 0; selected <= rest.length; selected += 1) {
					const others = rest.slice(0, selected).map(({ id }) => id);
					const facts = { chosen, dirty: row.unsaved, kind, others: restKinds.slice(0, selected) };
					const shown = shownGroups(harness.openEditorsMenu(row.id, others));
					const expected = expectedGroups(VSCODE_OPEN_EDITORS_CONTEXT, contextOf(facts));
					if (JSON.stringify(shown) !== JSON.stringify(expected)) {
						mismatches.push(
							`${JSON.stringify(facts)}: shown ${JSON.stringify(shown)}, VS Code ${JSON.stringify(expected)}`,
						);
					}
				}
			}
		}
		expect(mismatches.slice(0, 3)).toEqual([]);
	});

	it('acts on the rows selected with the one right-clicked, that one first, and on no others', async () => {
		const { copied, opened, openEditorsMenu, revealed, runs, store } = createFileTabMenuHarness();
		for (const path of ['/work/a.ts', '/work/b.ts', '/work/c.ts']) {
			store.dispatch({
				input: { kind: 'file', resource: { key: path, path } },
				preview: false,
				type: 'file-opened',
			});
		}
		// The tab row's own selection is another.
		const [a, b, c] = store.state.getState().tabs.tabs.map(({ id }) => id);
		store.dispatch({ id: a ?? '', selection: 'toggle', type: 'tab-selected' });
		const choose = async (tabId = '', others: readonly (string | undefined)[], id: string) => {
			const named = others.flatMap((other) => other ?? []);
			const item = openEditorsMenu(tabId, named)
				.flat()
				.find((candidate) => candidate.id === id);
			if (item === undefined || item.disabled) throw new Error(`No ${id} on ${tabId}.`);
			item.run();
			await Promise.all(runs);
		};
		await choose(c, [b], WORKBENCH_ACTION_IDS.copyFileOverlayTabPath);
		await choose(a, [], WORKBENCH_ACTION_IDS.copyFileOverlayTabPath);
		await choose(c, [b], WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS);
		await choose(c, [b], WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs);
		await choose(c, [b], WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs);
		const kept = store.state.getState().tabs.tabs.map(({ input }) => fileTabPath(input));
		await choose(c, [], WORKBENCH_ACTION_IDS.closeFileOverlayTab);
		expect({
			compared: opened.map((input) => ('change' in input ? input.change.title : null)),
			copied,
			kept,
			revealed,
			tabs: store.state.getState().tabs.tabs.map(({ input }) => fileTabPath(input)),
		}).toEqual({
			compared: ['c.ts ↔ b.ts'],
			copied: ['/work/c.ts\n/work/b.ts', '/work/a.ts'],
			kept: ['/work/b.ts', '/work/c.ts'],
			revealed: ['system /work/c.ts', 'system /work/b.ts'],
			tabs: ['/work/b.ts'],
		});
	});
});
