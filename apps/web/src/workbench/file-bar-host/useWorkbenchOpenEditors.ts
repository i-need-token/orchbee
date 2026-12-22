import type {
	ActionExecution,
	ActionInvocationSource,
	ActionMessageDescriptor,
	ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import * as React from 'react';

import { FILE_DRAG } from '../../file-drag';
import {
	fileTabName,
	fileTabPath,
	fileTabsDrag,
	splitFileTabPath,
	type FileOverlayChanges,
	type FileOverlayCommandSource,
	type FileOverlayStore,
	type FileTabContents,
} from '../../file-overlay';
import type { OpenEditorsHost, OpenEditorsTarget } from '../../open-editors';
import type { PointerDragCargo } from '../../pointer-drag';
import type { VirtualTreeMenuGroup } from '../../virtual-tree';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchFileOverlayTabTargetInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { buildOpenEditorsMenu } from './buildOpenEditorsMenu';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchOpenEditorsOptions {
	/** The Workbench's own scope, where the overlay's Actions resolve. */
	readonly actionScope: ActionScope;
	/** Source Control's changes in the active Workspace; null until the File Bar serves them. */
	readonly changes: FileOverlayChanges | null;
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'frameDrop' | 'typedRuntime' | 'workspaceTabs'
	>;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/** The overlay's tab Actions, and the row's, that the list runs from its buttons. */
type OpenEditorsRowActionId =
	| typeof WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.saveAllFileOverlayTabs;

/** The shown Workspace's tabs for the Explorer's Open Editors; null outside a Workspace. */
export function useWorkbenchOpenEditors({
	actionScope,
	changes,
	contentsOf,
	fileOverlay: { frameDrop, typedRuntime, workspaceTabs },
	reportActionOutcome,
	shortcutLabelForAction,
	workspaceId,
}: UseWorkbenchOpenEditorsOptions): OpenEditorsHost | null {
	const intl = useOrchbeeIntl();
	const runTabAction = useMemoizedFn(
		(
			actionId:
				| typeof WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs
				| typeof WORKBENCH_ACTION_IDS.closeFileOverlayTab
				| typeof WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
			target: OpenEditorsTarget,
			source: FileOverlayCommandSource,
		) => {
			if (workspaceId === null) return;
			const list = source === 'button' ? ('pointer' as const) : undefined;
			const input = { ...target, list, workspaceId };
			reportActionOutcome(source, () =>
				typedRuntime.execute(actionId, input, { scope: actionScope, source }),
			);
		},
	);
	const runRowAction = useMemoizedFn((actionId: OpenEditorsRowActionId) => {
		reportActionOutcome('button', () =>
			typedRuntime.execute(actionId, undefined, { scope: actionScope, source: 'button' }),
		);
	});
	/** VS Code's button of the list's header, which closes every editor in it, whatever row it is in. */
	const closeAll = useMemoizedFn(() => {
		const tabs =
			workspaceId === null ? [] : workspaceTabs(workspaceId).store.state.getState().tabs.tabs;
		const [first] = tabs;
		if (first === undefined) return;
		const target = { others: [], tabId: first.id };
		runTabAction(WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs, target, 'button');
	});
	const open = useMemoizedFn((...[tabId, how]: Parameters<OpenEditorsHost['open']>) => {
		if (workspaceId === null) return;
		const input = { open: how, tabId, workspaceId };
		// The list turned a click or a key into the open, so it runs the Action itself.
		reportActionOutcome('programmatic', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.selectFileOverlayTab, input, {
				scope: actionScope,
				source: 'programmatic',
			}),
		);
	});
	const carry = useMemoizedFn((tabIds: readonly string[]): PointerDragCargo | null => {
		const place = changes?.place() ?? null;
		if (workspaceId === null || place === null) return null;
		const { tabs } = workspaceTabs(workspaceId).store.state.getState().tabs;
		const held = tabs.filter(({ id }) => tabIds.includes(id));
		const files = fileTabsDrag(held, place.rules, workspaceId);
		const [first] = held;
		if (files === null || first === undefined) return null;
		// VS Code's list says how many it drags, or which one.
		return FILE_DRAG.carry(
			files,
			held.length === 1
				? fileTabName(first, splitFileTabPath(fileTabPath(first.input)).name, intl)
				: intl.formatNumber(held.length),
		);
	});
	const move = useMemoizedFn((tabIds: readonly string[], before: string | null) => {
		if (workspaceId === null) return;
		const input = { before, tabIds, workspaceId };
		reportActionOutcome('pointer', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.moveFileOverlayTab, input, {
				scope: actionScope,
				source: 'pointer',
			}),
		);
	});
	const menu = useMemoizedFn((tabIds: readonly string[]): readonly VirtualTreeMenuGroup[] => {
		if (workspaceId === null) return [];
		const { store } = workspaceTabs(workspaceId);
		const { tabs } = store.state.getState().tabs;
		const [id, ...others] = tabIds;
		const tab = tabs.find((each) => each.id === id);
		if (tab === undefined) return [];
		return buildOpenEditorsMenu(
			{ editor: contentsOf(workspaceId, store)?.editorOf(tab) ?? null, others, tab },
			{
				formatMessage: (descriptor: MessageDescriptor, values: ActionMessageDescriptor['values']) =>
					intl.formatMessage(descriptor, values),
				report: (source: ActionInvocationSource, start: () => ActionExecution<unknown>) => {
					reportActionOutcome(source, start);
				},
				scope: actionScope,
				shortcutLabelForAction,
				typedRuntime,
				workspaceId,
			},
		);
	});
	const keyInput = useMemoizedFn(
		(target: OpenEditorsTarget): WorkbenchFileOverlayTabTargetInput | undefined =>
			workspaceId === null ? undefined : { ...target, list: 'keys', workspaceId },
	);
	const closeKeys = shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeFileOverlayTab);
	const unpinKeys = shortcutLabelForAction(WORKBENCH_ACTION_IDS.unpinFileOverlayTab);
	const state = workspaceId === null ? null : workspaceTabs(workspaceId).store.state;
	return React.useMemo(
		() =>
			state === null
				? null
				: {
						carry,
						changes,
						close: (target, source) =>
							runTabAction(WORKBENCH_ACTION_IDS.closeFileOverlayTab, target, source),
						closeAll,
						frameDrop,
						keyInput,
						keys: { close: closeKeys, unpin: unpinKeys },
						menu,
						move,
						newUntitledFile: () => runRowAction(WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab),
						open,
						saveAll: () => runRowAction(WORKBENCH_ACTION_IDS.saveAllFileOverlayTabs),
						state,
						unpin: (target, source) =>
							runTabAction(WORKBENCH_ACTION_IDS.unpinFileOverlayTab, target, source),
					},
		[
			carry,
			changes,
			closeAll,
			closeKeys,
			frameDrop,
			keyInput,
			menu,
			move,
			open,
			runRowAction,
			runTabAction,
			state,
			unpinKeys,
		],
	);
}
