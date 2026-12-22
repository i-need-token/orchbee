import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import {
	listWorkspaceDockedContexts,
	workspaceHoldsArea,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import { listWorkbenchAreaMergeTargets } from '../model/listWorkbenchAreaMergeTargets';
import {
	readDockedAreaReturn,
	readWorkbenchDockedLayout,
	type WorkbenchDockedAreaReturn,
} from '../model/workbench-docked-layout';
import type { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAreaChange,
	WorkbenchAreaChangeReceipt,
	WorkbenchAuthority,
} from '../types/workbench-authority';
import {
	WORKBENCH_ACTION_IDS,
	workbenchAreaMergeInput,
	workbenchAreaRelocateInput,
	workbenchAreaSplitRatioInput,
	workbenchDockedAreaInput,
	type WorkbenchActionCatalog,
	type WorkbenchAreaSplitRatioInput,
	type WorkbenchDockedAreaInput,
} from './workbench-action-ids';

/** How an Area command shows what it moved once it commits. */
export interface WorkbenchAreaChangeOptions {
	/** Where to show afterwards, where the receipt alone does not say. */
	readonly place?:
		| ((receipt: WorkbenchAreaChangeReceipt) => WorkbenchAreaChangeReceipt)
		| undefined;
	/** What to show afterwards where the authority's answer names no place, as a whole Area's move. */
	readonly shows?: (() => WorkbenchAreaChangeReceipt | null) | undefined;
}

interface RegisterWorkbenchAreaLayoutActionsOptions {
	readonly authority: WorkbenchAuthority;
	/** Sends an Area command, then shows what it moved, with the keys, in this window. */
	readonly change: (
		context: ActionExecutionContext,
		change: WorkbenchAreaChange,
		options?: WorkbenchAreaChangeOptions,
	) => Promise<ActionResult<void>>;
	/** Where the docked Areas this window floats whole stood, which docking them reads. */
	readonly floatedAreas: Map<string, WorkbenchDockedAreaReturn>;
	readonly maximizedAreas: WorkbenchMaximizedAreas;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * The commands of whole Areas: a docked Area of Tabs maximized over its layout in this window or
 * restored, closed with all its Tabs, merged into another Area of Tabs; an Area of Tabs or the File
 * Bar moved within the layout, the floating window's docked in it; and a divider's new shares.
 * The Workspace's last docked Area of Tabs never closes or merges away, as the Session refuses.
 */
export function registerWorkbenchAreaLayoutActions({
	authority,
	change,
	floatedAreas,
	maximizedAreas,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchAreaLayoutActionsOptions): readonly ActionDisposable[] {
	const category = { id: 'panels', title: workbenchMessages.actionCategoryPanels };
	const hiddenWithoutAreas = (): ActionAvailability | null =>
		authority.changeAreas === undefined ? { kind: 'hidden' } : null;
	const workspaceOf = (workspaceId: string) =>
		projectWorkspaceRuntime.getSnapshot().workspaces.find(({ id }) => id === workspaceId);
	const holderOf = (terminalContextId: string): WorkbenchWorkspace | undefined =>
		projectWorkspaceRuntime
			.getSnapshot()
			.workspaces.find((workspace) => workspaceHoldsArea(workspace, terminalContextId));
	/** A docked Area of Tabs that is not its Workspace's last, by the input or the keys. */
	const dockedArea = (input: WorkbenchDockedAreaInput) => {
		const terminalContextId =
			input?.terminalContextId ??
			projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId;
		if (terminalContextId === undefined) return null;
		const workspace = holderOf(terminalContextId);
		if (workspace === undefined) return null;
		const docked = listWorkspaceDockedContexts(workspace);
		return docked.includes(terminalContextId) && docked.length > 1
			? { terminalContextId, workspace }
			: null;
	};
	const activeTabOf = (terminalContextId: string): string | null =>
		projectWorkspaceRuntime.getTerminalContext(terminalContextId)?.tabModel.getSnapshot()
			.activeTabId ?? null;
	const enabledWhen = (present: boolean): ActionAvailability =>
		present ? { kind: 'enabled' } : { kind: 'disabled' };
	const foreground = (key: string) => ({
		concurrency: 'serialize' as const,
		concurrencyKey: () => key,
		mode: 'foreground' as const,
	});

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: { ...foreground('area-maximize'), concurrency: 'parallel' as const },
				getAvailability: (_context, input) => {
					const area = dockedArea(input);
					return (
						hiddenWithoutAreas() ??
						(area === null
							? { kind: 'disabled' }
							: {
									checked: maximizedAreas.of(area.workspace.id) === area.terminalContextId,
									kind: 'enabled',
								})
					);
				},
				handler: {
					// How a window shows its layout is its own, so the Session hears nothing of it. The keys
					// go to the maximized Area, as the keys going to another docked Area restores it.
					execute: (_context, input) => {
						const area = dockedArea(input);
						if (area === null) return { code: 'area-unavailable', kind: 'blocked' };
						const { id } = area.workspace;
						if (maximizedAreas.of(id) === area.terminalContextId) {
							maximizedAreas.set(id, null);
							return { kind: 'completed' };
						}
						projectWorkspaceRuntime.focusArea(area.terminalContextId);
						maximizedAreas.set(id, area.terminalContextId);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.toggleMaximizeArea,
				input: workbenchDockedAreaInput,
				title: workbenchMessages.areasMaximizeToggle,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: foreground('area-close'),
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ?? enabledWhen(dockedArea(input) !== null),
				handler: {
					// The Area closes with all its Tabs, which ask first as a Tab set's close does, and then
					// leaves the layout.
					execute: async (context, input) => {
						const area = dockedArea(input);
						const tabIds = projectWorkspaceRuntime
							.getTerminalContext(area?.terminalContextId ?? '')
							?.tabModel.getSnapshot()
							.tabs.map((tab) => tab.id);
						if (area === null || tabIds === undefined || tabIds.length === 0) {
							return { code: 'area-unavailable', kind: 'blocked' };
						}
						const close = typedRuntime.execute(
							WORKBENCH_ACTION_IDS.closeTabSet,
							{ tabIds, terminalContextId: area.terminalContextId, whole: 'area' },
							{ scope, source: context.source },
						);
						context.signal.addEventListener('abort', () => close.cancel(), { once: true });
						return close.completion;
					},
				},
				id: WORKBENCH_ACTION_IDS.closeArea,
				input: workbenchDockedAreaInput,
				title: workbenchMessages.areasClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: foreground('area-merge'),
				// Search offers it for the Area the keys act on while that Area has one to merge into,
				// and its choice lists them, as the Area's menu does.
				getDiscoveryAvailability: () => {
					const focused = projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId;
					return (
						hiddenWithoutAreas() ??
						(focused !== undefined &&
						listWorkbenchAreaMergeTargets(projectWorkspaceRuntime, focused).length > 0
							? { kind: 'enabled' }
							: { kind: 'hidden' })
					);
				},
				getAvailability: (_context, input) => {
					const workspace = holderOf(input.terminalContextId);
					return (
						hiddenWithoutAreas() ??
						enabledWhen(
							workspace !== undefined &&
								input.targetTerminalContextId !== input.terminalContextId &&
								workspaceHoldsArea(workspace, input.targetTerminalContextId),
						)
					);
				},
				handler: {
					// The Tab the Area showed shows in the Area it joins.
					execute: (context, input) => {
						const tabId = activeTabOf(input.terminalContextId);
						return change(
							context,
							{ ...input, type: 'area-merge' },
							{ place: (receipt) => (tabId === null ? receipt : { ...receipt, tabId }) },
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.mergeArea,
				input: workbenchAreaMergeInput,
				title: workbenchMessages.areasMergeAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: foreground('area-relocate'),
				getAvailability: (_context, { area, destination, workspaceId }) => {
					const workspace = workspaceOf(workspaceId);
					const holds =
						workspace !== undefined &&
						(area.kind === 'file-bar' || workspaceHoldsArea(workspace, area.terminalContextId));
					return (
						hiddenWithoutAreas() ??
						enabledWhen(
							holds &&
								(destination.kind !== 'float' ||
									(area.kind === 'tabs' && dockedArea(area) !== null)),
						)
					);
				},
				handler: {
					// An Area of Tabs this window moves shows where it went, with the keys: one that floats
					// becomes the floating window, or joins the one there, which then holds its Tabs.
					execute: (context, input) => {
						const { area, destination, workspaceId } = input;
						if (area.kind !== 'tabs') return change(context, { ...input, type: 'area-relocate' });
						const { terminalContextId } = area;
						const floats = destination.kind === 'float';
						const workspace = workspaceOf(workspaceId);
						const stood =
							floats && workspace !== undefined
								? readDockedAreaReturn(readWorkbenchDockedLayout(workspace), terminalContextId)
								: null;
						if (stood === null) floatedAreas.delete(terminalContextId);
						else floatedAreas.set(terminalContextId, stood);
						const tabId = activeTabOf(terminalContextId);
						return change(
							context,
							{ ...input, type: 'area-relocate' },
							{
								shows: () => {
									const shown = floats
										? workspaceOf(workspaceId)?.floatingTerminalContextId
										: terminalContextId;
									return tabId === null || shown === undefined || shown === null
										? null
										: { tabId, terminalContextId: shown };
								},
							},
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.relocateArea,
				input: workbenchAreaRelocateInput,
				title: workbenchMessages.areasRelocate,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input: WorkbenchAreaSplitRatioInput) => input.splitId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					hiddenWithoutAreas() ?? enabledWhen(workspaceOf(input.workspaceId) !== undefined),
				handler: {
					execute: (context, input) => change(context, { ...input, type: 'area-split-ratio' }),
				},
				id: WORKBENCH_ACTION_IDS.resizeAreaSplit,
				input: workbenchAreaSplitRatioInput,
				title: workbenchMessages.areasSplitResize,
			}),
		),
	];
}
