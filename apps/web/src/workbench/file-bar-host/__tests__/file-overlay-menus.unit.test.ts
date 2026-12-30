import { describe, expect, it } from 'vitest';

import { fileTabPath, type FileOverlayMenuEntry } from '../../../file-overlay';
import { WORKBENCH_ACTION_IDS } from '../../actions/workbench-action-ids';
import { createFileTabMenuHarness, WORKSPACE_ID } from './file-tab-menu-harness';
import {
	VSCODE_EDITOR_TITLE,
	VSCODE_EDITOR_TITLE_CONTEXT,
	type VSCodeEditorMenuKey,
} from './vscode-editor-menus';
import {
	compareVSCodeMenuItems,
	expectedGroups,
	type ShownMenuItem,
	type VSCodeContext,
	type VSCodeMenuItem,
} from './vscode-menus';

const CHOSEN = { kind: 'file', resource: { key: '/chosen.ts', path: '/chosen.ts' } } as const;

/**
 * The items Orchbee adds to VS Code's tab menu, where they stand among VS Code's: the compare commands
 * of VS Code's Open Editors, which show only once they are asked for, and where Compare Selected takes
 * their place while two rows are selected.
 */
const ORCHBEE_ADDITIONS: readonly VSCodeMenuItem<VSCodeEditorMenuKey>[] = [
	{
		command: 'compareFiles',
		group: '1_compare',
		orchbee: { action: 'file-overlay.tab.compare-with-selected', kind: 'offered' },
		order: 20,
		title: 'Compare with Selected',
		when: { and: [{ key: 'resourceSelectedForCompare' }, { not: { key: 'listDoubleSelection' } }] },
	},
	{
		command: 'selectForCompare',
		group: '1_compare',
		orchbee: { action: 'file-overlay.tab.select-for-compare', kind: 'offered' },
		order: 30,
		title: 'Select for Compare',
		when: { not: { key: 'listDoubleSelection' } },
	},
];

const TAB_MENU = [...VSCODE_EDITOR_TITLE_CONTEXT, ...ORCHBEE_ADDITIONS].sort(
	compareVSCodeMenuItems,
);

/** What VS Code's menus know of the tab they are for. */
interface TabFacts {
	/** Whether the window has a file to compare others with. */
	readonly chosen: boolean;
	readonly count: number;
	readonly dirty: boolean;
	readonly language: 'markdown' | 'typescript';
	readonly last: boolean;
	readonly preview: boolean;
	/** Whether it is among the selected tabs of its row. */
	readonly selected: boolean;
	readonly selectedCount: number;
	readonly sticky: boolean;
}

/** What VS Code's context keys are set to for the tab a menu is for. */
function contextOf(facts: TabFacts): VSCodeContext<VSCodeEditorMenuKey> {
	return (key) => {
		switch (key) {
			case 'activeEditorCannotClose':
			case 'editorPartModal':
				return false;
			case 'activeEditorIsDirty':
				return facts.dirty;
			case 'activeEditorIsLastInGroup':
				return facts.last;
			case 'activeEditorIsNotPreview':
				return !facts.preview;
			case 'activeEditorIsPinned':
				return facts.sticky;
			case 'activeEditorAvailableEditorIds':
			case 'config.workbench.editor.enablePreview':
			case 'editorTabsVisible':
			case 'isFileSystemResource':
			case 'resourceSet':
			case 'SelectedEditorsInGroupFileOrUntitledResourceContextKey':
				return true;
			case 'groupEditorsCount':
				return facts.count;
			case 'listDoubleSelection':
				return facts.selected && facts.selectedCount === 2;
			case 'multipleEditorsSelectedInGroup':
				return facts.selectedCount > 1;
			case 'resourceLangId':
				return facts.language;
			// Every tab shows a file on this computer's disk.
			case 'resourceScheme':
				return 'file';
			case 'resourceSelectedForCompare':
				return facts.chosen;
			// VS Code shows Compare Selected on a tab not selected as well, where it does nothing.
			case 'twoEditorsSelectedInGroup':
				return facts.selected && facts.selectedCount === 2;
		}
	};
}

function shownGroups(entries: readonly FileOverlayMenuEntry[]): ShownMenuItem[][] {
	const groups: ShownMenuItem[][] = [[]];
	for (const entry of entries) {
		if (entry.kind === 'separator') groups.push([]);
		else groups.at(-1)?.push({ action: entry.id, disabled: entry.disabled, label: entry.label });
	}
	return groups.filter((group) => group.length > 0);
}

/**
 * Every row of up to three tabs, each opened in preview or not and with unsaved edits or not, with any
 * count pinned, any of them selected and a file to compare others with or none, and each tab of the
 * row with what VS Code's menus know of it.
 */
function* everyTab(): Generator<{
	readonly facts: TabFacts;
	readonly harness: ReturnType<typeof createFileTabMenuHarness>;
	readonly tabId: string;
}> {
	for (let count = 1; count <= 3; count += 1) {
		for (let mask = 0; mask < 4 ** count; mask += 1) {
			const previewMask = mask % 2 ** count;
			const dirtyMask = Math.floor(mask / 2 ** count);
			for (let stickyCount = 0; stickyCount <= count; stickyCount += 1) {
				const harness = createFileTabMenuHarness();
				const { store } = harness;
				for (let index = 0; index < count; index += 1) {
					const path = `/file-${index}.${index === 1 ? 'md' : 'ts'}`;
					store.dispatch({
						input: { kind: 'file', resource: { key: path, path } },
						preview: (previewMask & (1 << index)) !== 0,
						type: 'file-opened',
					});
				}
				for (const [index, tab] of store.state.getState().tabs.tabs.entries()) {
					if ((dirtyMask & (1 << index)) !== 0) {
						store.dispatch({ id: tab.id, type: 'unsaved-changed', unsaved: true });
					}
				}
				for (const tab of store.state.getState().tabs.tabs.slice(0, stickyCount)) {
					store.dispatch({ id: tab.id, type: 'tab-stuck' });
				}
				for (const chosen of [false, true]) {
					if (chosen) harness.comparisons.choose(WORKSPACE_ID, { side: CHOSEN });
					// A file opened in preview replaced the preview before it.
					const shown = store.state.getState().tabs.tabs.length;
					for (let selectedMask = 1; selectedMask < 2 ** shown; selectedMask += 1) {
						const { tabs } = store.state.getState();
						const selected = tabs.tabs.filter((_tab, index) => (selectedMask & (1 << index)) !== 0);
						for (const [index, { id }] of selected.entries()) {
							if (index === 0) store.dispatch({ id, type: 'tab-activated' });
							else store.dispatch({ id, selection: 'toggle', type: 'tab-selected' });
						}
						for (const [index, tab] of tabs.tabs.entries()) {
							const facts: TabFacts = {
								chosen,
								count: tabs.tabs.length,
								dirty: tab.unsaved,
								language: fileTabPath(tab.input).endsWith('.md') ? 'markdown' : 'typescript',
								last: index === tabs.tabs.length - 1,
								preview: tab.id === tabs.previewId,
								selected: selected.includes(tab),
								selectedCount: selected.length,
								sticky: index < tabs.stickyCount,
							};
							yield { facts, harness, tabId: tab.id };
						}
					}
				}
			}
		}
	}
}

describe('file overlay menus', () => {
	it('keeps the VS Code menu data in VS Code’s menu order', () => {
		for (const menu of [VSCODE_EDITOR_TITLE_CONTEXT, VSCODE_EDITOR_TITLE]) {
			expect([...menu].sort(compareVSCodeMenuItems)).toEqual(menu);
		}
	});

	it('shows VS Code’s tab menu for every tab: its items, groups, titles and greyed items', () => {
		const mismatches: string[] = [];
		for (const { facts, harness, tabId } of everyTab()) {
			const shown = shownGroups(harness.menu(tabId));
			const expected = expectedGroups(TAB_MENU, contextOf(facts));
			if (JSON.stringify(shown) !== JSON.stringify(expected)) {
				mismatches.push(
					`${JSON.stringify(facts)}: shown ${JSON.stringify(shown)}, VS Code ${JSON.stringify(expected)}`,
				);
			}
		}
		expect(mismatches).toEqual([]);
	});

	it('shows VS Code’s title actions for every active tab: buttons, then More Actions by group', () => {
		const mismatches: string[] = [];
		for (const { facts, harness, tabId } of everyTab()) {
			// VS Code's title actions know nothing of the tabs selected with the active one.
			if (!facts.selected || facts.selectedCount > 1) continue;
			const { buttons, more } = harness.titleActions(tabId);
			const shown = [
				buttons.map((button) => ({
					action: button.id,
					disabled: button.disabled,
					label: button.label,
				})),
				...shownGroups(more),
			];
			const [navigation = []] = expectedGroups(
				VSCODE_EDITOR_TITLE.filter((item) => item.group === 'navigation'),
				contextOf(facts),
			);
			const expected = [
				navigation,
				...expectedGroups(
					VSCODE_EDITOR_TITLE.filter((item) => item.group !== 'navigation'),
					contextOf(facts),
				),
			];
			if (JSON.stringify(shown) !== JSON.stringify(expected)) {
				mismatches.push(
					`${JSON.stringify(facts)}: shown ${JSON.stringify(shown)}, VS Code ${JSON.stringify(expected)}`,
				);
			}
		}
		expect(mismatches).toEqual([]);
	});

	it('acts on the tab right-clicked, not the active one', async () => {
		const { copied, menu, opened, revealed, runs, store } = createFileTabMenuHarness();
		for (const path of ['/work/src/a.ts', '/b.ts', '/work/c.ts']) {
			store.dispatch({
				input: { kind: 'file', resource: { key: path, path } },
				preview: false,
				type: 'file-opened',
			});
		}
		const [first, outside] = store.state.getState().tabs.tabs;
		const choose = async (tabId: string | undefined, id: string) => {
			const entry = menu(tabId ?? '').find((candidate) => candidate.id === id);
			if (entry?.kind === 'command') entry.run();
			await Promise.all(runs);
		};
		for (const tab of [first, outside]) {
			for (const id of [
				WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
				WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
				WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer,
				WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
			]) {
				await choose(tab?.id, id);
			}
		}
		await choose(first?.id, WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare);
		await choose(outside?.id, WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected);
		await choose(first?.id, WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs);
		expect({
			compared: opened.map((input) => ('change' in input ? input.change.title : null)),
			copied,
			revealed,
			tabs: store.state.getState().tabs.tabs.map((tab) => fileTabPath(tab.input)),
		}).toEqual({
			compared: ['a.ts ↔ b.ts'],
			copied: ['/work/src/a.ts', 'src/a.ts', '/b.ts', '/b.ts'],
			revealed: ['explorer /work/src/a.ts', 'system /work/src/a.ts', 'system /b.ts'],
			tabs: ['/work/src/a.ts'],
		});
	});

	it("copies from a Panel's title the path it says, wherever the files' root stands", async () => {
		const { copied, copyRelativePathFromTitle, menu, runs, store } = createFileTabMenuHarness();
		store.dispatch({
			input: { kind: 'file', resource: { key: '/work/src/a.ts', path: '/work/src/a.ts' } },
			preview: false,
			type: 'file-opened',
		});
		const tabId = store.state.getState().tabs.activeId ?? '';
		copyRelativePathFromTitle(tabId, '/');
		await Promise.all(runs);
		copyRelativePathFromTitle(tabId, '/elsewhere');
		await Promise.all(runs);
		const entry = menu(tabId).find(
			(candidate) => candidate.id === WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
		);
		if (entry?.kind === 'command') entry.run();
		await Promise.all(runs);
		expect(copied).toEqual(['work/src/a.ts', 'src/a.ts', 'src/a.ts']);
	});

	it('acts on the tabs selected with the one right-clicked, that one first, and on no others', async () => {
		const { copied, menu, opened, runs, store } = createFileTabMenuHarness();
		const open = (path: string) =>
			store.dispatch({
				input: { kind: 'file', resource: { key: path, path } },
				preview: false,
				type: 'file-opened',
			});
		for (const path of ['/work/src/a.ts', '/b.ts', '/work/c.ts', '/d.ts']) open(path);
		const row = () => store.state.getState().tabs.tabs.map(({ input }) => fileTabPath(input));
		const choose = async (path: string, id: string) => {
			const { tabs } = store.state.getState().tabs;
			const tabId = tabs.find(({ input }) => fileTabPath(input) === path)?.id ?? '';
			const entry = menu(tabId).find((candidate) => candidate.id === id);
			if (entry?.kind !== 'command' || entry.disabled) throw new Error(`No ${id} on ${path}.`);
			entry.run();
			await Promise.all(runs);
		};
		const select = (first: string, second: string) => {
			open(first);
			const { tabs } = store.state.getState().tabs;
			const id = tabs.find(({ input }) => fileTabPath(input) === second)?.id ?? '';
			store.dispatch({ id, selection: 'toggle', type: 'tab-selected' });
		};
		select('/work/src/a.ts', '/work/c.ts');
		await choose('/work/c.ts', WORKBENCH_ACTION_IDS.copyFileOverlayTabPath);
		await choose('/work/c.ts', WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath);
		await choose('/b.ts', WORKBENCH_ACTION_IDS.copyFileOverlayTabPath);
		await choose('/work/c.ts', WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs);
		await choose('/work/c.ts', WORKBENCH_ACTION_IDS.pinFileOverlayTab);
		const pinned = row().slice(0, store.state.getState().tabs.stickyCount);
		await choose('/work/src/a.ts', WORKBENCH_ACTION_IDS.unpinFileOverlayTab);
		const unpinned = store.state.getState().tabs.stickyCount === 0;
		await choose('/work/src/a.ts', WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs);
		const kept = [...row()].sort();
		for (const path of ['/b.ts', '/d.ts']) open(path);
		select('/work/src/a.ts', '/work/c.ts');
		await choose('/b.ts', WORKBENCH_ACTION_IDS.closeFileOverlayTab);
		await choose('/work/src/a.ts', WORKBENCH_ACTION_IDS.closeFileOverlayTab);
		expect({
			compared: opened.map((input) => ('change' in input ? input.change.title : null)),
			copied,
			kept,
			pinned,
			tabs: row(),
			unpinned,
		}).toEqual({
			compared: ['c.ts ↔ a.ts'],
			copied: ['/work/c.ts\n/work/src/a.ts', 'c.ts\nsrc/a.ts', '/b.ts'],
			kept: ['/work/c.ts', '/work/src/a.ts'],
			pinned: ['/work/c.ts', '/work/src/a.ts'],
			tabs: ['/d.ts'],
			unpinned: true,
		});
	});
});
