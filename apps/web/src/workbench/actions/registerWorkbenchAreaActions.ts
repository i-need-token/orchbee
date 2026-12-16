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
	collectPanelLeaves,
	findPanel,
	getContentDisplayedTerminal,
	panelContentId,
	panelShownTerminal,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import { showWorkbenchClientTarget } from '../model/workbench-client-selection';
import { workbenchActiveLocationsEqual } from '../model/workbench-terminal-location-activation';
import type { WorkbenchContentMoveMenu, WorkbenchTabMoveMenu } from '../model/WorkbenchMoveMenu';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAreaChange,
	WorkbenchAreaChangeReceipt,
	WorkbenchAuthority,
} from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import { createSharedChildTerminal } from './createSharedChildTerminal';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchContentTerminalCreateInput,
	type WorkbenchFloatingAreaInput,
	workbenchContentMoveInput,
	workbenchContentTerminalCreateInput,
	workbenchFloatingAreaInput,
	workbenchPanelIntoPanelInput,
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
	readonly floatingAreaModes: WorkbenchFloatingAreaModes;
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly tabMoveMenu: WorkbenchTabMoveMenu;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * The Area commands of the content, Panel and Tab layers: a content's move, the keyboard's Move to
 * menus of a content and of a Tab, a new terminal content, a whole Panel's float and moves to a Tab or
 * into a Panel, a whole Tab's move to another Area, a new Area or a floating window, and a floating
 * window's dock and merge. Each sends its source by its full place, then shows where the change left
 * what it moved and gives that the keyboard, in a floating window too, unless the person moved on
 * while the authority decided; a floating window the change made or filled shows as a window.
 * Without the Area commands they are hidden.
 */
export function registerWorkbenchAreaActions({
	authority,
	beginTerminalHandover,
	contentMoveMenu,
	floatingAreaModes,
	maximizedAreas,
	projectWorkspaceRuntime,
	scope,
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
			if (workspace.floatingTerminalContextIds?.includes(terminalContextId) === true) {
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
	/** The keyboard follows what moved: a file to its view, anything else as a terminal takes it. */
	const focusShown = (place: WorkbenchAreaChangeReceipt, handover: WorkbenchTerminalHandover) => {
		const panel =
			place.tabId === undefined || place.panelId === undefined
				? null
				: panelAt({
						panelId: place.panelId,
						tabId: place.tabId,
						terminalContextId: place.terminalContextId,
					});
		const shown = panel?.contents.find(
			(content) => panelContentId(content) === panel.shownContentId,
		);
		if (shown?.kind === 'file') {
			projectWorkspaceRuntime.claimFileContentInputFocus()?.(shown.contentId);
			return;
		}
		handover.complete();
	};
	const change = async (
		context: ActionExecutionContext,
		areaChange: WorkbenchAreaChange,
		{ makesWindow, place = (receipt) => receipt, shows }: WorkbenchAreaChangeOptions,
	): Promise<ActionResult<void>> => {
		const { changeAreas } = authority;
		if (changeAreas === undefined) return { kind: 'unsupported' };
		const origin = projectWorkspaceRuntime.getSnapshot().activeLocation;
		const handover = beginTerminalHandover();
		const release = makesWindow ? floatingAreaModes.expect() : undefined;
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
		if (area?.floating === true) floatingAreaModes.show(shown.terminalContextId);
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
		// The keyboard follows what this window moved, into whichever Area it went, whose keys then act
		// there, as a press in it would make them.
		if (area.floating) projectWorkspaceRuntime.showArea(shown.terminalContextId);
		projectWorkspaceRuntime.focusArea(shown.terminalContextId);
		focusShown(shown, handover);
		return { kind: 'completed' };
	};
	/** The content the focused Panel of the active Tab shows. */
	const activeContent = () => {
		const terminalContext = projectWorkspaceRuntime.getFocusedTerminalContext();
		const store = terminalContext?.panelWorkspaceStore;
		const tabId = store?.getActiveTabId() ?? null;
		const tab = store?.getSnapshot().tabs.find((candidate) => candidate.tabId === tabId);
		if (terminalContext === null || tabId === null || tab === undefined) return null;
		const panel = findPanel(tab.root, tab.maximizedPanelId ?? tab.focusedPanelId);
		if (panel === null) return null;
		return {
			contentId: panel.shownContentId,
			panelId: panel.id,
			tabId,
			terminalContextId: terminalContext.terminalContextId,
		};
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
	/** The Panel a new terminal content joins, and the directory its shown terminal reported. */
	const contentTerminalTarget = (input: WorkbenchContentTerminalCreateInput) => {
		const target = input ?? activeContent();
		if (target === null) return null;
		const panel = panelAt(target);
		if (panel === null) return null;
		const terminal = panelShownTerminal(panel);
		const shown = terminal === null ? null : getContentDisplayedTerminal(terminal);
		// A child terminal may run on another machine, whose directory names nothing here.
		const cwd =
			shown !== null && shown.presentationId === terminal?.primaryPresentation.presentationId
				? (shown.currentCwd ?? undefined)
				: undefined;
		return {
			cwd,
			panelId: panel.id,
			tabId: target.tabId,
			terminalContextId: target.terminalContextId,
		};
	};
	/**
	 * A floating window of one Tab and one Panel, and the Tab it docks to: the current one of the docked
	 * Area this window's keys last acted on, else of the first.
	 */
	const dockTarget = ({ terminalContextId }: WorkbenchFloatingAreaInput) => {
		const area = areaOf(terminalContextId);
		const [tab, ...otherTabs] = tabsOf(terminalContextId);
		if (area?.floating !== true || tab === undefined || otherTabs.length > 0) return null;
		const [panel, ...otherPanels] = collectPanelLeaves(tab.root);
		if (panel === undefined || otherPanels.length > 0) return null;
		const docked = projectWorkspaceRuntime.getCurrentDockedArea(area.workspace);
		return {
			docked,
			dockedTabId:
				projectWorkspaceRuntime.getTerminalContext(docked)?.panelWorkspaceStore.getActiveTabId() ??
				null,
			panelId: panel.id,
			tabId: tab.tabId,
		};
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
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					(panelAt(input)?.contents.some(
						(content) => panelContentId(content) === input.contentId,
					) === true
						? { kind: 'enabled' }
						: { kind: 'disabled' }),
				handler: {
					execute: (context, input) =>
						change(
							context,
							{ ...input, type: 'content-move' },
							{ makesWindow: input.destination.kind === 'float' },
						),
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
						change(
							context,
							{
								destination: input.destination,
								moved:
									input.groupId === undefined
										? { kind: 'tab', tabId: input.tabId }
										: { groupId: input.groupId, kind: 'group' },
								terminalContextId: input.terminalContextId,
								type: 'tab-relocate',
							},
							{ makesWindow: input.destination.kind === 'float' },
						),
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
				execution: {
					concurrency: 'parallel',
					concurrencyKey: (input) => `content-terminal:${input?.panelId ?? 'focused'}`,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					if (authority.areaCommands !== true) return { kind: 'hidden' };
					return contentTerminalTarget(input) === null ? { kind: 'disabled' } : { kind: 'enabled' };
				},
				handler: {
					execute: async (context, input) => {
						const target = contentTerminalTarget(input);
						if (target === null) return { code: 'active-tab-unavailable', kind: 'blocked' };
						return await createSharedChildTerminal(
							context,
							{
								content: true,
								...(target.cwd === undefined ? {} : { cwd: target.cwd }),
								panelId: target.panelId,
								tabId: target.tabId,
								terminalContextId: target.terminalContextId,
							},
							{ authority, beginTerminalHandover, runtime: projectWorkspaceRuntime },
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.createContentTerminal,
				input: workbenchContentTerminalCreateInput,
				title: workbenchMessages.panelNewContentTerminal,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => {
					const hidden = hiddenWithoutAreas();
					if (hidden !== null) return hidden;
					const area = areaOf(input.terminalContextId);
					const tabs = tabsOf(input.terminalContextId);
					const alone =
						area?.floating === true &&
						tabs.length === 1 &&
						tabs[0] !== undefined &&
						collectPanelLeaves(tabs[0].root).length === 1;
					return panelAt(input) === null || alone ? { kind: 'disabled' } : { kind: 'enabled' };
				},
				handler: {
					execute: (context, input) =>
						change(context, { ...input, type: 'panel-float' }, { makesWindow: true }),
				},
				id: WORKBENCH_ACTION_IDS.floatPanel,
				input: workbenchPanelTargetInput,
				title: workbenchMessages.panelFloat,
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
					execute: (context, input) =>
						change(context, { ...input, type: 'panel-new-tab' }, { makesWindow: false }),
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
					execute: (context, input) =>
						change(context, { ...input, type: 'panel-to-tab' }, { makesWindow: false }),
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
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					(panelAt(input) === null ||
					(input.targetTerminalContextId === input.terminalContextId &&
						input.targetTabId === input.tabId &&
						input.targetPanelId === input.panelId) ||
					panelAt({
						panelId: input.targetPanelId,
						tabId: input.targetTabId,
						terminalContextId: input.targetTerminalContextId,
					}) === null
						? { kind: 'disabled' }
						: { kind: 'enabled' }),
				handler: {
					execute: (context, input) => {
						// The window that moved the Panel goes on showing what it showed, now in the Panel it
						// joined, which the other windows leave as they show it.
						const shownContentId = panelAt(input)?.shownContentId;
						return change(
							context,
							{ ...input, type: 'panel-join' },
							{
								makesWindow: false,
								place: (receipt) =>
									shownContentId === undefined
										? receipt
										: { ...receipt, contentId: shownContentId },
							},
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.movePanelIntoPanel,
				input: workbenchPanelIntoPanelInput,
				title: workbenchMessages.panelMoveIntoPanel,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ??
					(dockTarget(input) === null ? { kind: 'disabled' } : { kind: 'enabled' }),
				handler: {
					execute: (context, input) => {
						const target = dockTarget(input);
						if (target === null) return { code: 'area-unavailable', kind: 'blocked' };
						// A Workspace without a Tab takes the window's Tab as its first.
						if (target.dockedTabId === null) {
							return change(
								context,
								{
									targetTerminalContextId: target.docked,
									terminalContextId: input.terminalContextId,
									type: 'area-merge',
								},
								{ makesWindow: false, place: (receipt) => ({ ...receipt, tabId: target.tabId }) },
							);
						}
						return change(
							context,
							{
								panelId: target.panelId,
								tabId: target.tabId,
								targetTabId: target.dockedTabId,
								targetTerminalContextId: target.docked,
								terminalContextId: input.terminalContextId,
								type: 'panel-to-tab',
							},
							{ makesWindow: false },
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.dockFloatingArea,
				input: workbenchFloatingAreaInput,
				title: workbenchMessages.floatingWindowDock,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => floatingAvailability(input),
				handler: {
					execute: (context, input) => {
						const area = areaOf(input.terminalContextId);
						if (area?.floating !== true) return { code: 'area-unavailable', kind: 'blocked' };
						// The Tab the window showed shows in the Area it joins.
						const tabId =
							projectWorkspaceRuntime
								.getTerminalContext(input.terminalContextId)
								?.tabModel.getSnapshot().activeTabId ?? null;
						return change(
							context,
							{
								targetTerminalContextId: area.workspace.terminalContextId,
								terminalContextId: input.terminalContextId,
								type: 'area-merge',
							},
							{
								makesWindow: false,
								place: (receipt) => (tabId === null ? receipt : { ...receipt, tabId }),
							},
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.mergeFloatingArea,
				input: workbenchFloatingAreaInput,
				title: workbenchMessages.floatingWindowPutBack,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: (_context, input) => {
					const availability = floatingAvailability(input);
					return availability.kind === 'enabled' &&
						floatingAreaModes.modeOf(input.terminalContextId) === 'pip'
						? { kind: 'disabled' }
						: availability;
				},
				handler: {
					// How a window shows is this window's own, so the Session hears nothing of it.
					execute: (_context, input) => {
						if (areaOf(input.terminalContextId)?.floating !== true) {
							return { code: 'area-unavailable', kind: 'blocked' };
						}
						if (floatingAreaModes.modeOf(input.terminalContextId) === 'pip') {
							return { kind: 'unchanged' };
						}
						floatingAreaModes.set(input.terminalContextId, 'pip');
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.shrinkFloatingArea,
				input: workbenchFloatingAreaInput,
				title: workbenchMessages.floatingWindowPip,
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
							{ tabIds, terminalContextId: input.terminalContextId },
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
			maximizedAreas,
			projectWorkspaceRuntime,
			scope,
			typedRuntime,
		}),
	];
}
