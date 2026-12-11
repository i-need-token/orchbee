import { fileTimelineMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { RefObject } from 'react';

import { FILE_OVERLAY_ACTION_IDS, splitFileTabPath, type FileChangeSide } from '../../file-overlay';
import {
	useVirtualTreeMenu,
	type VirtualTreeContextMenuEvent,
	type VirtualTreeMenuGroup,
	type VirtualTreeMenuItem,
	type VirtualTreeMenuState,
	type VirtualTreeModel,
} from '../../virtual-tree';
import type { TimelineItemRow } from '../model/timeline-rows';
import { timelineTime } from '../model/timeline-time';
import type { TimelineModel, TimelineTreeItem } from '../model/TimelineModel';
import type { TimelineCommand, TimelineItem, TimelineOpenInput } from '../types/timeline';
import { formatTimelineTime } from '../utils/formatTimelineTime';
import type { TimelineCommands } from './useTimelineCommands';

interface TimelineMenuOptions {
	readonly commands: TimelineCommands;
	readonly model: TimelineModel | null;
	readonly treeReference: RefObject<HTMLElement | null>;
	readonly workspaceId: string | null;
}

/** The file a version is of, which a compare titles it by. */
function sidePath(side: FileChangeSide): string {
	return side.resource.path;
}

/** VS Code's Compare Selected: the older of two items' versions on the left, the newer on the right. */
function compareSelectedInput(
	intl: IntlShape,
	selection: readonly TimelineItemRow[],
	workspaceId: string,
): TimelineOpenInput | null {
	const items = selection
		.map(({ item }) => item)
		.sort((one, other) => one.timestamp - other.timestamp);
	const [left, right] = items;
	if (items.length !== 2 || left === undefined || right === undefined) return null;
	if (left.side === null || right.side === null) return null;
	const describe = ({ label, timestamp }: TimelineItem): string =>
		label === '' ? formatTimelineTime(intl, timelineTime(timestamp, Date.now()), 'ago') : label;
	// The versions are of the files the items' timeline reads, where the comparison reads them too.
	const { terminal } = left.open({ focus: true, preview: true }) ?? {};
	return {
		change: {
			kind: 'change',
			left: left.side,
			right: right.side,
			title: intl.formatMessage(fileTimelineMessages.compareSelectedTitle, {
				left: describe(left),
				leftName: splitFileTabPath(sidePath(left.side)).name,
				right: describe(right),
				rightName: splitFileTabPath(sidePath(right.side)).name,
			}),
		},
		focus: true,
		preview: true,
		terminal,
		workspaceId,
	};
}

/** The selected items, newest first, when the row is one of several; null otherwise. */
function timelineSelection(
	tree: VirtualTreeModel<string, TimelineTreeItem>,
	key: string,
): readonly TimelineItemRow[] | null {
	if (tree.selection.size < 2 || !tree.selection.has(key)) return null;
	const rows: TimelineItemRow[] = [];
	for (let index = 0; index < tree.rowCount; index += 1) {
		const row = tree.rowAt(index)?.element;
		if (row?.kind === 'item' && tree.selection.has(row.key)) rows.push(row);
	}
	return rows.length > 1 ? rows : null;
}

/**
 * The timeline's context menu, as VS Code's: an item's commands by its source's groups, or, when the
 * item is one of several selected, the commands for several of its source's, with Compare Selected
 * for two that show versions of files. An item without commands and the empty space show no menu.
 */
export function useTimelineMenu({
	commands,
	model,
	treeReference,
	workspaceId,
}: TimelineMenuOptions): VirtualTreeMenuState<string, TimelineTreeItem> {
	const intl = useOrchbeeIntl();
	return useVirtualTreeMenu(
		treeReference,
		({
			row,
		}: VirtualTreeContextMenuEvent<string, TimelineTreeItem>): readonly VirtualTreeMenuGroup[] => {
			const element = row?.element;
			if (model === null || workspaceId === null || element?.kind !== 'item') return [];
			const selection = timelineSelection(model.tree, element.key);
			const compared =
				selection === null ? null : compareSelectedInput(intl, selection, workspaceId);
			const compare: readonly TimelineCommand[] =
				compared === null
					? []
					: [
							{
								actionId: FILE_OVERLAY_ACTION_IDS.openFile,
								input: compared,
								label: intl.formatMessage(fileTimelineMessages.compareSelected),
							},
						];
			const own = element.item.menu(
				selection?.flatMap(({ item, source }) => (source === element.source ? [item] : [])) ?? null,
			);
			return [compare, ...own].flatMap((group, groupIndex) => {
				const items = group.flatMap((command, index): VirtualTreeMenuItem[] => {
					const offered = commands.offered(command, 'context-menu');
					if (offered === null) return [];
					return [
						{
							disabled: offered.disabled,
							id: `${String(groupIndex)}-${String(index)}`,
							label: command.label,
							run: () => commands.run(command, 'context-menu'),
							shortcut: undefined,
						},
					];
				});
				return items.length === 0 ? [] : [items];
			});
		},
	);
}
