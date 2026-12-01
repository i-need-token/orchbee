import {
	ActionRuntime,
	createTypedActionRuntime,
	defineAction,
	type ActionMessageDescriptor,
} from '@orchbee/actions';
import { createOrchbeeIntl, fileOverlayMessages, type MessageDescriptor } from '@orchbee/i18n';
import { describe, expect, it } from 'vitest';

import {
	FileOverlayRegistry,
	fileTabPath,
	type FileOverlayMenuEntry,
	type FileOverlayOpenFile,
} from '../../../file-overlay';
import { FileSessionRegistry, MemoryFileSessionPort } from '../../../file-session';
import { registerWorkbenchFileComparisonActions } from '../registerWorkbenchFileComparisonActions';
import { registerWorkbenchFileOverlayActions } from '../registerWorkbenchFileOverlayActions';
import { registerWorkbenchFileTabPathActions } from '../registerWorkbenchFileTabPathActions';
import { registerWorkbenchReopenWithAction } from '../registerWorkbenchReopenWithAction';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
} from '../../actions/workbench-action-ids';
import { buildFileOverlayTitleActions, buildFileTabMenuEntries } from '../file-overlay-menus';
import { WorkbenchFileComparisons } from '../WorkbenchFileComparisons';
import {
	VSCODE_EDITOR_TITLE,
	VSCODE_EDITOR_TITLE_CONTEXT,
	type VSCodeCondition,
	type VSCodeMenuItem,
} from './vscode-editor-menus';

const WORKSPACE_ID = 'workspace-1';

const CHOSEN = { kind: 'file', resource: { key: '/chosen.ts', path: '/chosen.ts' } } as const;

/**
 * The items Orchbee adds to VS Code's tab menu, where they stand among VS Code's: the compare commands
 * of VS Code's Open Editors, whose place the tab row has.
 */
const ORCHBEE_ADDITIONS: readonly VSCodeMenuItem[] = [
	{
		command: 'compareFiles',
		group: '1_compare',
		orchbee: { action: 'file-overlay.tab.compare-with-selected', kind: 'offered' },
		order: 20,
		title: 'Compare with Selected',
		when: { key: 'resourceSelectedForCompare' },
	},
	{
		command: 'selectForCompare',
		group: '1_compare',
		orchbee: { action: 'file-overlay.tab.select-for-compare', kind: 'offered' },
		order: 30,
		title: 'Select for Compare',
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
	readonly sticky: boolean;
}

/** One item as a menu shows it: its Action, label and whether it is greyed. */
interface ShownItem {
	readonly action: string;
	readonly disabled: boolean;
	readonly label: string;
}

/**
 * VS Code's menu order: the `navigation` group first, an ungrouped item last and the other groups by
 * locale order, then by order, then by title.
 */
function compareVSCodeMenuItems(first: VSCodeMenuItem, second: VSCodeMenuItem): number {
	if (first.group !== second.group) {
		if (first.group === '') return 1;
		if (second.group === '') return -1;
		if (first.group === 'navigation') return -1;
		if (second.group === 'navigation') return 1;
		const groups = first.group.localeCompare(second.group);
		if (groups !== 0) return groups;
	}
	if (first.order !== second.order) return first.order - second.order;
	return first.title.localeCompare(second.title);
}

/** Evaluates a condition with the context keys VS Code sets for the tab a menu is for. */
function holds(condition: VSCodeCondition | undefined, facts: TabFacts): boolean {
	if (condition === undefined) return true;
	if ('and' in condition) return condition.and.every((part) => holds(part, facts));
	if ('or' in condition) return condition.or.some((part) => holds(part, facts));
	if ('not' in condition) return !holds(condition.not, facts);
	if ('notEquals' in condition) return facts.count !== condition.notEquals;
	if ('equals' in condition) {
		// Every tab shows a file on this computer's disk.
		const value = condition.key === 'resourceLangId' ? facts.language : 'file';
		return condition.equals === value;
	}
	switch (condition.key) {
		case 'activeEditorCannotClose':
		case 'editorPartModal':
		case 'multipleEditorsSelectedInGroup':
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
			return true;
		case 'resourceSelectedForCompare':
			return facts.chosen;
	}
}

/** The items of a VS Code menu that Orchbee offers and VS Code shows for a tab, group by group. */
function expectedGroups(menu: readonly VSCodeMenuItem[], facts: TabFacts): ShownItem[][] {
	const groups = new Map<string, ShownItem[]>();
	for (const item of menu) {
		if (item.orchbee.kind !== 'offered' || !holds(item.when, facts)) continue;
		const shown = {
			action: item.orchbee.action,
			disabled: !holds(item.precondition, facts),
			label: item.title,
		};
		groups.set(item.group, [...(groups.get(item.group) ?? []), shown]);
	}
	return [...groups.values()];
}

function shownGroups(entries: readonly FileOverlayMenuEntry[]): ShownItem[][] {
	const groups: ShownItem[][] = [[]];
	for (const entry of entries) {
		if (entry.kind === 'separator') groups.push([]);
		else groups.at(-1)?.push({ action: entry.id, disabled: entry.disabled, label: entry.label });
	}
	return groups.filter((group) => group.length > 0);
}

/** The shown Workspace's overlay with its Actions, and the menus for any of its tabs. */
function createHarness() {
	const intl = createOrchbeeIntl('en-US');
	const registry = new FileOverlayRegistry(true);
	const store = registry.store(WORKSPACE_ID);
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	const typedRuntime = createTypedActionRuntime<WorkbenchActionCatalog>(runtime);
	const copied: string[] = [];
	const opened: Parameters<FileOverlayOpenFile>[0][] = [];
	const revealed: string[] = [];
	const comparisons = new WorkbenchFileComparisons({
		openFile: (input) => {
			opened.push(input);
			return {
				cancel: () => undefined,
				completion: Promise.resolve({ kind: 'completed' }),
				executionId: 'open',
				getSnapshot: () => {
					throw new Error('A comparison read how its open went.');
				},
				subscribe: () => ({ dispose: () => undefined }),
			};
		},
		readIntl: () => intl,
		tabsOf: () => ({ dispatch: () => undefined, store }),
	});
	const tabOf = (id: string | undefined) => {
		const { activeId, tabs } = store.state.getState().tabs;
		return tabs.find((tab) => tab.id === (id ?? activeId));
	};
	registerWorkbenchFileComparisonActions({
		comparisons,
		scope,
		tabOf,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	registerWorkbenchReopenWithAction({
		reopen: () => Promise.resolve({ kind: 'cancelled' }),
		scope,
		tabOf,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	const sessions = new MemoryFileSessionPort();
	sessions.setRoot(WORKSPACE_ID, '/work');
	registerWorkbenchFileTabPathActions({
		clipboard: {
			writeText: (text) => {
				copied.push(text);
				return Promise.resolve();
			},
		},
		revealInExplorer: ({ path }) => revealed.push(`explorer ${path}`),
		scope,
		sessions: new FileSessionRegistry(sessions),
		tabOf,
		typedRuntime,
		workspaceId: WORKSPACE_ID,
	});
	// The overlay's saves register these, offered for every tab whose text they can save.
	for (const id of [
		WORKBENCH_ACTION_IDS.saveFileOverlayTab,
		WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
	] as const) {
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'file', title: fileOverlayMessages.categoryFile },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'save',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: { execute: () => ({ kind: 'completed' }) },
				id,
				input: workbenchFileOverlayTabInput,
				title: fileOverlayMessages.save,
			}),
		);
	}
	registerWorkbenchFileOverlayActions({
		dispatch: (event) => {
			store.dispatch(event);
		},
		fileOpened: () => false,
		focusOverlay: () => undefined,
		getState: () => store.state.getState(),
		// Desktop's file manager on Windows, whose name VS Code's titles below carry.
		localFileHost: {
			arrivingPaths: () => Promise.resolve(null),
			reveal: (path) => revealed.push(`system ${path}`),
			saveAs: () => Promise.resolve(null),
			system: 'windows',
		},
		openings: store.openings,
		previews: registry,
		quickNavigateKeys: () => [],
		scope,
		tabPicker: {
			navigate: () => false,
			pick: () => Promise.resolve(null),
			showing: () => false,
		},
		typedRuntime,
		untitledName: (number) => `Untitled-${String(number)}`,
		workspaceId: WORKSPACE_ID,
	});
	const runs: Promise<unknown>[] = [];
	const options = (tabId: string) => ({
		// The English labels, which are VS Code's titles.
		formatMessage: (descriptor: MessageDescriptor, values: ActionMessageDescriptor['values']) =>
			intl.formatMessage(descriptor, values),
		report: (_source: unknown, start: () => { readonly completion: Promise<unknown> }) => {
			runs.push(start().completion);
		},
		scope,
		shortcutLabelForAction: () => undefined,
		tabId,
		typedRuntime,
		unsaved: store.state.getState().tabs.tabs.find((tab) => tab.id === tabId)?.unsaved === true,
		workspaceId: WORKSPACE_ID,
	});
	return {
		comparisons,
		copied,
		menu: (tabId: string) => buildFileTabMenuEntries(options(tabId)),
		opened,
		revealed,
		runs,
		store,
		titleActions: (tabId: string) => buildFileOverlayTitleActions(options(tabId)),
	};
}

/**
 * Every row of up to three tabs, each opened in preview or not and with unsaved edits or not, with any
 * count pinned and a file to compare others with or none, and each tab of the row with what VS Code's
 * menus know of it.
 */
function* everyTab(): Generator<{
	readonly facts: TabFacts;
	readonly harness: ReturnType<typeof createHarness>;
	readonly tabId: string;
}> {
	for (let count = 1; count <= 3; count += 1) {
		for (let mask = 0; mask < 4 ** count; mask += 1) {
			const previewMask = mask % 2 ** count;
			const dirtyMask = Math.floor(mask / 2 ** count);
			for (let stickyCount = 0; stickyCount <= count; stickyCount += 1) {
				const harness = createHarness();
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
				const { tabs } = store.state.getState();
				for (const chosen of [false, true]) {
					if (chosen) harness.comparisons.choose(WORKSPACE_ID, { side: CHOSEN });
					for (const [index, tab] of tabs.tabs.entries()) {
						const facts: TabFacts = {
							chosen,
							count: tabs.tabs.length,
							dirty: tab.unsaved,
							language: fileTabPath(tab.input).endsWith('.md') ? 'markdown' : 'typescript',
							last: index === tabs.tabs.length - 1,
							preview: tab.id === tabs.previewId,
							sticky: index < tabs.stickyCount,
						};
						yield { facts, harness, tabId: tab.id };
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
			const expected = expectedGroups(TAB_MENU, facts);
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
			harness.store.dispatch({ id: tabId, type: 'tab-activated' });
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
				facts,
			);
			const expected = [
				navigation,
				...expectedGroups(
					VSCODE_EDITOR_TITLE.filter((item) => item.group !== 'navigation'),
					facts,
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
		const { copied, menu, opened, revealed, runs, store } = createHarness();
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
});
