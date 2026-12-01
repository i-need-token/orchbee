import * as React from 'react';

import type { TreeViewport } from '../../layout/TreeViewport';
import type { VirtualTreeRow } from '../../model/virtual-tree-types';
import type {
	VirtualTreeRowLeadRenderer,
	VirtualTreeRowRenderer,
} from '../../types/virtual-tree-row-renderer';
import { rowElementId, segmentElementId } from '../../utils/tree-element-ids';
import { VirtualTreeRowView } from '../virtual-tree-row-view/VirtualTreeRowView';

interface VirtualTreeSlotProps<K, T> {
	readonly viewport: TreeViewport<K, T>;
	/**
	 * Which slot this is, `focused` for the focused row while it is outside the visible rows, or the
	 * key of a row that holds its own controls.
	 */
	readonly slot: number | 'focused' | { readonly control: string };
	readonly treeId: string;
	readonly renderRow: VirtualTreeRowRenderer<K, T>;
	/** Whether a row that cannot expand gives its twistie's room to its content's leading icon. */
	readonly alignIconWithTwistie?: ((row: VirtualTreeRow<K, T>) => boolean) | undefined;
	readonly renderLead: VirtualTreeRowLeadRenderer<K, T> | undefined;
}

/**
 * One row element, kept for whichever row its slot shows, so a scroll draws only the slots whose row
 * changed, or kept for one row that holds its own controls.
 */
export function VirtualTreeSlot<K, T>({
	alignIconWithTwistie,
	renderLead,
	renderRow,
	slot,
	treeId,
	viewport,
}: VirtualTreeSlotProps<K, T>): React.ReactNode {
	const shown = React.useSyncExternalStore(viewport.subscribe, () => {
		if (typeof slot === 'object') return viewport.control(slot.control);
		return slot === 'focused' ? viewport.focusedRow : viewport.slot(slot);
	});
	if (shown === null) return null;
	const { focused, row, selected } = shown;
	const id = rowElementId(treeId, shown.index);
	const match = viewport.model.matchOf(row);
	const expanded = row.collapsible && !row.collapsed;
	const compact =
		row.segments.length > 1
			? {
					drop: shown.dropSegment,
					expanded: row.collapsible ? expanded : undefined,
					focused: shown.focusedSegment,
					id,
					level: row.level,
					positionInSet: shown.positionInSet,
					selected,
					setSize: shown.setSize,
				}
			: null;
	return (
		<VirtualTreeRowView
			alignIcon={!row.collapsible && (alignIconWithTwistie?.(row) ?? false)}
			collapsible={row.collapsible}
			control={typeof slot === 'object'}
			depth={shown.depth}
			dropSide={shown.dropSide}
			dropTarget={shown.dropTarget}
			expanded={expanded}
			focused={focused}
			height={shown.height}
			lead={renderLead?.(row) ?? null}
			loading={row.loading}
			place={{
				id,
				index: shown.index,
				kind: 'item',
				labelledBy: compact === null ? undefined : segmentElementId(id, row.segments.length - 1),
				level: row.level,
				positionInSet: shown.positionInSet,
				setSize: shown.setSize,
			}}
			selected={selected}
			top={shown.top}
		>
			{renderRow(row, {
				compact,
				focused,
				highlightedLabel: match.label,
				highlights: match.highlights,
				hovered: shown.hovered,
				selected,
				sticky: false,
			})}
		</VirtualTreeRowView>
	);
}
