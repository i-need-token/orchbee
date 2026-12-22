import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';

import { listWorkspaceDockedContexts } from '../../project-workspace';
import {
	findPanel,
	panelContentId,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { resolveWorkbenchFloatingDock } from '../model/resolveWorkbenchFloatingDock';
import {
	findDockedAreaSplit,
	readWorkbenchDockedLayout,
	type WorkbenchDockedAreaReturn,
} from '../model/workbench-docked-layout';
import { showWorkbenchClientTarget } from '../model/workbench-client-selection';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type { WorkbenchContentMoveMenu, WorkbenchTabMoveMenu } from '../model/WorkbenchMoveMenu';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAreaChange,
	WorkbenchAreaChangeReceipt,
	WorkbenchAuthority,
} from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchFloatingAreaInput,
	workbenchContentMoveInput,
	workbenchFloatingAreaInput,
	workbenchPanelNewTabInput,
	workbenchPanelTargetInput,
	workbenchPanelToTabInput,
	workbenchTabRelocateInput,
} from './workbench-action-ids';
import {
	registerWorkbenchAreaLayoutActions,
	type WorkbenchAreaChangeOptions,
} from './registerWorkbenchAreaLayoutActions';

interface RegisterWorkbenchAreaActionsOptions {
	readonly authority: WorkbenchAuthority;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly contentMoveMenu: WorkbenchContentMoveMenu;
	/** Where the docked Areas this window floats whole stood, which docking them reads. */
	readonly floatedAreas: Map<string, WorkbenchDockedAreaReturn>;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	/** Whether this window shows a layout's first Area of Tabs alone, as the mobile layout does. */
	readonly showsOneArea: () => boolean;
	readonly tabMoveMenu: WorkbenchTabMoveMenu;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/** Whether a change puts what it moves into an Area of Tabs that floats, by what `floats` answers. */
function entersFloatingWindow(
	change: WorkbenchAreaChange,
	floats: (terminalContextId: string) => boolean,
): boolean {
	switch (change.type) {
		case 'area-relocate':
			return change.destination.kind === 'float';
		case 'area-split-ratio':
			return false;
		case 'panel-float':
			return true;
		case 'area-merge':
		case 'panel-new-tab':
		case 'panel-to-tab':
			return floats(change.targetTerminalContextId);
		case 'content-move':
		case 'tab-relocate': {
			const { destination } = change;
			if (destination.kind === 'float') return true;
			return (
				destination.kind !== 'new-area' &&
				destination.terminalContextId !== undefined &&
				floats(destination.terminalContextId)
			);
		}
	}
}

/**
 * The Area commands of the content, Panel and Tab layers: a content's move, the keyboard's Move to
 * menus of a content and of a Tab, a whole Panel's moves to the floating window, to a Tab or into a
 * Panel, a whole Tab's move to another Area, a new Area or the floating window, and the floating
 * window's return to the layout and its close. Each sends its source by its full place, then shows
 * where the change left what it moved and gives that the keyboard, in the floating window too, unless
 * the person moved on while the authority decided; the floating window shows large for what the
 * change put there. Without the Area commands they are hidden.
 */
export function registerWorkbenchAreaActions({
	authority,
	beginTerminalHandover,
	contentMoveMenu,
	floatedAreas,
	floatingWindows,
	maximizedAreas,
	projectWorkspaceRuntime,
	scope,
	showsOneArea,
	tabMoveMenu,
	typedRuntime,
}: RegisterWorkbenchAreaActionsOptions): readonly ActionDisposable[] {
	const category = { id: 'panels', title: workbenchMessages.actionCategoryPanels };
	const tabsCategory = { id: 'tabs', title: workbenchTabMessages.actionCategoryTabs };
	const tabsOf = (terminalContextId: string) =>
		projectWorkspaceRuntime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot()
			.tabs ?? [];
	const panelAt = (place: {
		readonly panelId: string;
		readonly tabId: string;
		readonly terminalContextId: string;
	}): PanelLeaf | null => {
		const tab = tabsOf(place.terminalContextId).find(({ tabId }) => tabId === place.tabId);
		return tab === undefined ? null : findPanel(tab.root, place.panelId);
	};
	/** The Workspace an Area of Tabs belongs to, and whether that Area floats. */
	const areaOf = (terminalContextId: string) => {
		for (const workspace of projectWorkspaceRuntime.getSnapshot().workspaces) {
			if (workspace.floatingTerminalContextId === terminalContextId) {
				return { floating: true, workspace };
			}
			if (listWorkspaceDockedContexts(workspace).includes(terminalContextId)) {
				return { floating: false, workspace };
			}
		}
		return null;
	};
	const hiddenWithoutAreas = (): ActionAvailability | null =>
		authority.changeAreas === undefined ? { kind: 'hidden' } : null;
	/**
	 * The keyboard follows what moved: a file to its view, anything else as a terminal takes it, once
	 * the menu that asked has closed, as the file's view takes no keys while one shows.
	 */
	const focusShown = (place: WorkbenchAreaChangeReceipt, handover: WorkbenchTerminalHandover) => {
		const panel =
			place.tabId === undefined || place.panelId === undefined
				? null
				: panelAt({
						panelId: place.panelId,
						tabId: place.tabId,
						terminalContextId: place.terminalContextId,
					});
		const shown = panel?.content;
		if (shown?.kind === 'file') {
			const { contentId } = shown;
			handover.complete(() => projectWorkspaceRuntime.claimFileContentInputFocus()?.(contentId));
			return;
		}
		handover.complete();
	};
	/** The content the focused Panel of the active Tab holds. */
	const activeContent = () => {
		const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
		const store = terminalContext?.panelWorkspaceStore;
		const tabId = store?.getActiveTabId() ?? null;
		const tab = store?.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
		if (terminalContext === null || tabId === null || tab === undefined) return null;
		const panel = findPanel(tab.root, tab.maximizedPanelId ?? tab.focusedPanelId);
		if (panel === null) return null;
		return {
			contentId: panelContentId(panel.content),
			panelId: panel.id,
			tabId,
			terminalContextId: terminalContext.terminalContextId,
		};
	};
	/** Gives the layout the keys, in the Tab the keys act on, though this window moved away its content. */
	const leaveKeysInLayout = (handover: WorkbenchTerminalHandover): void => {
		const shown = activeContent();
		if (shown !== null) {
			projectWorkspaceRuntime
				.getTerminalContext(shown.terminalContextId)
				?.panelWorkspaceStore.transition({
					panelId: shown.panelId,
					tabId: shown.tabId,
					type: 'panel-focused',
				});
		}
		handover.complete();
	};
	const change = async (
		context: ActionExecutionContext,
		areaChange: WorkbenchAreaChange,
		{ place = (receipt) => receipt, shows }: WorkbenchAreaChangeOptions = {},
	): Promise<ActionResult<void>> => {
		const { changeAreas } = authority;
		if (changeAreas === undefined) return { kind: 'unsupported' };
		const origin = projectWorkspaceRuntime.getSnapshot().activeLocation;
		const handover = beginTerminalHandover();
		// What is dropped on the small window stays in it; anything else that goes there shows large.
		const from =
			'workspaceId' in areaChange
				? areaChange.workspaceId
				: areaOf(areaChange.terminalContextId)?.workspace.id;
		const small =
			context.source === 'pointer' && from !== undefined && floatingWindows.takesDropSmall(from);
		const release =
			!small && entersFloatingWindow(areaChange, floatingWindows.holdsArea)
				? floatingWindows.expect()
				: undefined;
		let result: ActionResult<WorkbenchAreaChangeReceipt>;
		try {
			result = await changeAreas(context, areaChange);
		} finally {
			release?.();
		}
		if (result.kind !== 'completed') {
			// Nothing moved, so the keyboard goes back where it was, as a menu that asked leaves it.
			if (
				!context.signal.aborted &&
				handover.held() &&
				workbenchActiveLocationsEqual(origin, projectWorkspaceRuntime.getSnapshot().activeLocation)
			) {
				handover.complete();
			}
			return result.kind === 'unchanged' ? { kind: 'unchanged' } : result;
		}
		const receipt = result.value ?? shows?.() ?? null;
		if (receipt === null) return { kind: 'completed' };
		const shown = result.value === undefined ? receipt : place(receipt);
		const area = areaOf(shown.terminalContextId);
		let large = true;
		if (area?.floating === true) {
			if (small) large = floatingWindows.bringForward(area.workspace.id);
			else floatingWindows.show(area.workspace.id, 'area');
		}
		if (
			area === null ||
			shown.tabId === undefined ||
			context.signal.aborted ||
			!handover.held() ||
			!workbenchActiveLocationsEqual(origin, projectWorkspaceRuntime.getSnapshot().activeLocation)
		) {
			return { kind: 'completed' };
		}
		showWorkbenchClientTarget(
			projectWorkspaceRuntime,
			shown.panelId === undefined
				? { kind: 'tab', tabId: shown.tabId, terminalContextId: shown.terminalContextId }
				: {
						...(shown.contentId === undefined ? {} : { contentId: shown.contentId }),
						kind: 'panel',
						panelId: shown.panelId,
						tabId: shown.tabId,
						terminalContextId: shown.terminalContextId,
					},
		);
		// The small window only shows what it was given: the layout keeps the keys.
		if (!large) {
			leaveKeysInLayout(handover);
			return { kind: 'completed' };
		}
		// The keyboard follows what this window moved, into whichever Area it went, whose keys then act
		// there, as a press in it would make them: a docked one comes out from under the large window.
		projectWorkspaceRuntime.enterArea(shown.terminalContextId);
		focusShown(shown, handover);
		return { kind: 'completed' };
	};
	/**
	 * The Tab a Tab's Move to list moves: the one a key pressed in a Tab row stands on, as the keys
	 * name it, else the active Tab of the Area the keys act on.
	 */
	const keyedTab = (context: ActionAvailabilityContext) => {
		const tabId = context.focus?.['tabId'];
		const terminalContextId = context.focus?.['terminalContextId'];
		if (typeof tabId === 'string' && typeof terminalContextId === 'string') {
			return tabsOf(terminalContextId).some((tab) => tab.tabId === tabId)
				? { tabId, terminalContextId }
				: null;
		}
		const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
		const activeTabId = terminalContext?.panelWorkspaceStore.getActiveTabId() ?? null;
		return terminalContext === null || activeTabId === null
			? null
			: { tabId: activeTabId, terminalContextId: terminalContext.terminalContextId };
	};
	const floatingAvailability = (input: WorkbenchFloatingAreaInput): ActionAvailability =>
		hiddenWithoutAreas() ??
		(areaOf(input.terminalContextId)?.floating === true
			? { kind: 'enabled' }
			: { kind: 'disabled' });
	const execution = {
		concurrency: 'serialize' as const,
		concurrencyKey: (input: { readonly terminalContextId: string }) => input.terminalContextId,
		mode: 'foreground' as const,
	};

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => {
					const panel = panelAt(input);
					return (
						hiddenWithoutAreas() ??
						(panel !== null && panelContentId(panel.content) === input.contentId
							? { kind: 'enabled' }
							: { kind: 'disabled' })
					);
				},
				handler: {
					execute: (context, input) => change(context, { ...input, type: 'content-move' }),
				},
				id: WORKBENCH_ACTION_IDS.moveContent,
				input: workbenchContentMoveInput,
				title: workbenchMessages.contentMoveMenu,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-content-move-menu',
					mode: 'foreground',
				},
				getAvailability: () =>
					hiddenWithoutAreas() ??
					(activeContent() === null ? { kind: 'disabled' } : { kind: 'enabled' }),
				handler: {
					execute: () => {
						const target = activeContent();
						if (target === null) return { code: 'active-tab-unavailable', kind: 'blocked' };
						contentMoveMenu.open(target);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.moveActiveContent,
				input: noActionInput,
				title: workbenchMessages.contentMoveAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: tabsCategory,
				execution,
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					((
						input.groupId === undefined
							? tabsOf(input.terminalContextId).some(({ tabId }) => tabId === input.tabId)
							: (projectWorkspaceRuntime
									.getTerminalContext(input.terminalContextId)
									?.tabModel.getSnapshot()
									.groups.some(({ id }) => id === input.groupId) ?? false)
					)
						? { kind: 'enabled' }
						: { kind: 'disabled' }),
				handler: {
					execute: (context, input) =>
						change(context, {
							destination: input.destination,
							moved:
								input.groupId === undefined
									? { kind: 'tab', tabId: input.tabId }
									: { groupId: input.groupId, kind: 'group' },
							terminalContextId: input.terminalContextId,
							type: 'tab-relocate',
						}),
				},
				id: WORKBENCH_ACTION_IDS.relocateTab,
				input: workbenchTabRelocateInput,
				title: workbenchTabMessages.tabMoveMenu,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: tabsCategory,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'active-tab-move-menu',
					mode: 'foreground',
				},
				getAvailability: (context) =>
					hiddenWithoutAreas() ??
					(keyedTab(context) === null ? { kind: 'disabled' } : { kind: 'enabled' }),
				handler: {
					execute: (context) => {
						const target = keyedTab(context);
						if (target === null) return { code: 'active-tab-unavailable', kind: 'blocked' };
						tabMoveMenu.open(target);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.moveActiveTab,
				input: noActionInput,
				title: workbenchTabMessages.tabMoveAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => {
					const floating = areaOf(input.terminalContextId)?.floating === true;
					return (
						hiddenWithoutAreas() ??
						(panelAt(input) === null || floating ? { kind: 'disabled' } : { kind: 'enabled' })
					);
				},
				handler: {
					execute: (context, input) => change(context, { ...input, type: 'panel-float' }),
				},
				id: WORKBENCH_ACTION_IDS.floatPanel,
				input: workbenchPanelTargetInput,
				title: workbenchMessages.floatingWindowMoveInto,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					(panelAt(input) === null || areaOf(input.targetTerminalContextId) === null
						? { kind: 'disabled' }
						: { kind: 'enabled' }),
				handler: {
					execute: (context, input) => change(context, { ...input, type: 'panel-new-tab' }),
				},
				id: WORKBENCH_ACTION_IDS.movePanelToNewTab,
				input: workbenchPanelNewTabInput,
				title: workbenchMessages.panelMoveToNewTab,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					(panelAt(input) === null ||
					// A Panel stands beside another of its own Tab by that Tab's own move.
					(input.targetTerminalContextId === input.terminalContextId &&
						input.targetTabId === input.tabId) ||
					(input.targetPanelId === undefined
						? !tabsOf(input.targetTerminalContextId).some(
								({ tabId }) => tabId === input.targetTabId,
							)
						: panelAt({
								panelId: input.targetPanelId,
								tabId: input.targetTabId,
								terminalContextId: input.targetTerminalContextId,
							}) === null)
						? { kind: 'disabled' }
						: { kind: 'enabled' }),
				handler: {
					execute: (context, input) => change(context, { ...input, type: 'panel-to-tab' }),
				},
				id: WORKBENCH_ACTION_IDS.movePanelToTab,
				input: workbenchPanelToTabInput,
				title: workbenchMessages.panelMoveToTab,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => floatingAvailability(input),
				handler: {
					execute: async (context, input) => {
						const { terminalContextId } = input;
						const area = areaOf(terminalContextId);
						if (area?.floating !== true) return { code: 'area-unavailable', kind: 'blocked' };
						const { workspace } = area;
						const dock = resolveWorkbenchFloatingDock(projectWorkspaceRuntime, workspace, {
							floatedAreas,
							showsOneArea: showsOneArea(),
						});
						// The Tab the window showed shows in the Area it joins or becomes.
						const tabId =
							projectWorkspaceRuntime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot()
								.activeTabId ?? null;
						if (dock.kind === 'join') {
							return change(
								context,
								{
									targetTerminalContextId: dock.terminalContextId,
									terminalContextId,
									type: 'area-merge',
								},
								{ place: (receipt) => (tabId === null ? receipt : { ...receipt, tabId }) },
							);
						}
						const workspaceId = workspace.id;
						const result = await change(
							context,
							{
								area: { kind: 'tabs', terminalContextId },
								destination: dock.destination,
								type: 'area-relocate',
								workspaceId,
							},
							{ shows: () => (tabId === null ? null : { tabId, terminalContextId }) },
						);
						if (result.kind !== 'completed') return result;
						floatedAreas.delete(terminalContextId);
						// Back where it stood it has the room it had there; the half it came back with will do
						// where that is refused.
						const { ratio } = dock;
						const docked = areaOf(terminalContextId);
						const split =
							docked === null
								? null
								: findDockedAreaSplit(
										readWorkbenchDockedLayout(docked.workspace),
										terminalContextId,
									);
						if (ratio !== null && split !== null && split.ratio !== ratio) {
							await authority.changeAreas?.(context, {
								previousRatio: split.ratio,
								ratio,
								splitId: split.splitId,
								type: 'area-split-ratio',
								workspaceId,
							});
						}
						return result;
					},
				},
				id: WORKBENCH_ACTION_IDS.mergeFloatingArea,
				input: workbenchFloatingAreaInput,
				title: workbenchMessages.floatingWindowDockLayout,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => floatingAvailability(input),
				handler: {
					// A window closes with all its Tabs, which ask first as a Tab set's close does.
					execute: async (context, input) => {
						if (areaOf(input.terminalContextId)?.floating !== true) {
							return { code: 'area-unavailable', kind: 'blocked' };
						}
						const tabIds = projectWorkspaceRuntime
							.getTerminalContext(input.terminalContextId)
							?.tabModel.getSnapshot()
							.tabs.map((tab) => tab.id);
						if (tabIds === undefined || tabIds.length === 0) {
							return { code: 'area-unavailable', kind: 'blocked' };
						}
						const close = typedRuntime.execute(
							WORKBENCH_ACTION_IDS.closeTabSet,
							{ tabIds, terminalContextId: input.terminalContextId, whole: 'floating-window' },
							{ scope, source: context.source },
						);
						context.signal.addEventListener('abort', () => close.cancel(), { once: true });
						return close.completion;
					},
				},
				id: WORKBENCH_ACTION_IDS.closeFloatingArea,
				input: workbenchFloatingAreaInput,
				title: workbenchMessages.floatingWindowClose,
			}),
		),
		...registerWorkbenchAreaLayoutActions({
			authority,
			change,
			floatedAreas,
			maximizedAreas,
			projectWorkspaceRuntime,
			scope,
			typedRuntime,
		}),
	];
}
