import type { ActionInvocationSource } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import type { FileOverlayOpenFile } from '../../../file-overlay';
import {
	VirtualTree,
	VirtualTreeMenu,
	type VirtualTreeOpenEvent,
	type VirtualTreeRow,
	type VirtualTreeRowState,
	type VirtualTreeSurface,
} from '../../../virtual-tree';
import { TIMELINE_ROW_HEIGHT } from '../../constants/timeline-rows';
import type { TimelineCommands } from '../../hooks/useTimelineCommands';
import { useTimelineMenu } from '../../hooks/useTimelineMenu';
import type { TimelineModel, TimelineState, TimelineTreeItem } from '../../model/TimelineModel';
import type { TimelineCommand, TimelineItem } from '../../types/timeline';
import { TimelineItemRow } from '../timeline-item-row/TimelineItemRow';
import { TimelineMoreRow } from '../timeline-more-row/TimelineMoreRow';

interface TimelineTreeProps {
	readonly commands: TimelineCommands;
	readonly model: TimelineModel;
	/** Opens what an item opens, from the section's own scope. */
	readonly openFile: (input: Parameters<FileOverlayOpenFile>[0]) => void;
	readonly platform: KeyboardShortcutPlatform;
	readonly state: TimelineState;
	/** The surface the list stands on. */
	readonly surface: VirtualTreeSurface;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
	readonly workspaceId: string;
}

/** An item's row starts with its icon, which stands in the chevron's place, as a file's does. */
function startsWithIcon({ element }: VirtualTreeRow<string, TimelineTreeItem>): boolean {
	return element.kind === 'item';
}

/**
 * The timeline's list: a tree of items without chevrons, whose rows show their hover beside the
 * list. A click previews what an item opens and leaves the keys in the list.
 */
export function TimelineTree({
	commands,
	model,
	openFile,
	platform,
	state,
	surface,
	treeReference,
	workspaceId,
}: TimelineTreeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const menu = useTimelineMenu({ commands, model, treeReference, workspaceId });
	const run = useMemoizedFn((command: TimelineCommand, source: ActionInvocationSource) =>
		commands.run(command, source),
	);
	const loadMore = useMemoizedFn(() => model.loadMore());
	const subscribeToTree = React.useMemo(
		() => (listener: () => void) => model.tree.subscribe(listener),
		[model],
	);
	const severalSelected = React.useSyncExternalStore(
		subscribeToTree,
		() => model.tree.selection.size > 1,
	);
	const { editing } = state;
	const finishRename = useMemoizedFn((item: TimelineItem, name: string | null) => {
		if (name !== null && name !== '' && name !== item.rename?.value) item.rename?.apply(name);
		const tree = treeReference.current;
		model.edit(null);
		// The keys go back to the list unless the person took them elsewhere.
		const active = tree?.ownerDocument.activeElement ?? null;
		if (tree === null || active === null) return;
		if (active === tree.ownerDocument.body || tree.contains(active)) {
			tree.focus({ preventScroll: true });
		}
	});
	const renderRow = React.useMemo(
		() =>
			(
				row: VirtualTreeRow<string, TimelineTreeItem>,
				{ focused, hovered, selected, sticky }: VirtualTreeRowState,
			): React.ReactNode => {
				const { element } = row;
				if (element.kind === 'root') return null;
				if (element.kind === 'more') return <TimelineMoreRow row={element} onLoad={loadMore} />;
				const { item } = element;
				// The buttons act on one item, so the rows of several selected show none.
				const several = selected && severalSelected;
				const showsButtons = (hovered || focused) && !several;
				return (
					<TimelineItemRow
						inline={
							showsButtons
								? item.inline().filter((command) => commands.offered(command, 'button') !== null)
								: []
						}
						row={element}
						standsOut={hovered || focused || selected}
						onRename={
							editing === element.key && !sticky ? (name) => finishRename(item, name) : null
						}
						onRun={(command) => run(command, 'button')}
					/>
				);
			},
		[commands, editing, finishRename, loadMore, run, severalSelected],
	);
	// VS Code's `open` of an item runs its command, unless several are selected.
	const open = useMemoizedFn(
		({ pinned, preserveFocus, row }: VirtualTreeOpenEvent<string, TimelineTreeItem>) => {
			const { element } = row;
			if (element.kind === 'more') {
				model.loadMore();
				return;
			}
			if (element.kind !== 'item' || model.tree.selection.size > 1) return;
			const input = element.item.open({ focus: !preserveFocus, preview: !pinned });
			if (input !== null) openFile(input);
		},
	);
	const navigationLabel = useMemoizedFn(
		({ element }: VirtualTreeRow<string, TimelineTreeItem>): string => {
			if (element.kind === 'item') return element.item.label;
			return element.kind === 'more' ? intl.formatMessage(fileTimelineMessages.loadMore) : '';
		},
	);
	// VS Code shows none over the name an item is typed in.
	const hoverCard = useMemoizedFn(
		({ element }: VirtualTreeRow<string, TimelineTreeItem>): React.ReactNode =>
			element.kind === 'item' && editing !== element.key
				? element.item.tooltip((command) => commands.run(command, 'button'))
				: null,
	);
	return (
		<VirtualTreeMenu menu={menu}>
			<VirtualTree
				alignIconWithTwistie={startsWithIcon}
				hoverCard={hoverCard}
				keyboardNavigationLabel={navigationLabel}
				keyboardScope={{ widget: 'timeline' }}
				label={intl.formatMessage(fileTimelineMessages.title)}
				maxStickyRows={0}
				model={model.tree}
				platform={platform}
				renderRow={renderRow}
				rowHeight={TIMELINE_ROW_HEIGHT}
				surface={surface}
				treeReference={treeReference}
				onContextMenu={menu.onTreeContextMenu}
				onOpen={open}
			/>
		</VirtualTreeMenu>
	);
}
