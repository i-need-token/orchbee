import * as React from 'react';

import type { TreeViewport } from '../../layout/TreeViewport';
import type {
	VirtualTreeRowLeadRenderer,
	VirtualTreeRowRenderer,
} from '../../types/virtual-tree-row-renderer';
import type { VirtualTreeSurface } from '../../types/virtual-tree-surface';
import { VirtualTreeRowView } from '../virtual-tree-row-view/VirtualTreeRowView';
import styles from './VirtualTreeStickyRows.module.css';

interface VirtualTreeStickyRowsProps<K, T> {
	readonly viewport: TreeViewport<K, T>;
	readonly renderLead: VirtualTreeRowLeadRenderer<K, T> | undefined;
	readonly renderRow: VirtualTreeRowRenderer<K, T>;
	/** The surface the tree stands on, whose color the sticky rows paint. */
	readonly surface: VirtualTreeSurface;
}

/**
 * The rows that stick at the top of the tree while their descendants scroll beneath them, drawn over
 * the rows. They repeat rows the tree already names, so assistive tools skip them, and they show
 * neither focus nor selection, as in VS Code. Each depth keeps its element, so a scroll redraws only
 * the sticky rows that changed.
 */
export function VirtualTreeStickyRows<K, T>({
	renderLead,
	renderRow,
	surface,
	viewport,
}: VirtualTreeStickyRowsProps<K, T>): React.ReactNode {
	const count = React.useSyncExternalStore(viewport.subscribe, () => viewport.stickyCount);
	const height = React.useSyncExternalStore(viewport.subscribe, () => viewport.stickyHeight);
	if (count === 0) return null;
	// A row pushed up slides beneath the rows above it, as in VS Code, so deeper rows paint first.
	const rows: React.ReactNode[] = [];
	for (let index = count - 1; index >= 0; index -= 1) {
		rows.push(
			<StickySlot
				index={index}
				key={index}
				renderLead={renderLead}
				renderRow={renderRow}
				viewport={viewport}
			/>,
		);
	}
	return (
		<div
			aria-hidden='true'
			className={styles['sticky']}
			data-surface={surface}
			style={{ '--ob-comp-virtual-tree-sticky-height': `${height}px` }}
		>
			{rows}
		</div>
	);
}

interface StickySlotProps<K, T> {
	readonly viewport: TreeViewport<K, T>;
	/** The depth among the sticky rows, outermost first. */
	readonly index: number;
	readonly renderLead: VirtualTreeRowLeadRenderer<K, T> | undefined;
	readonly renderRow: VirtualTreeRowRenderer<K, T>;
}

function StickySlot<K, T>({
	index,
	renderLead,
	renderRow,
	viewport,
}: StickySlotProps<K, T>): React.ReactNode {
	const sticky = React.useSyncExternalStore(viewport.subscribe, () => viewport.stickyRow(index));
	if (sticky === null) return null;
	const { row } = sticky;
	const expanded = row.collapsible && !row.collapsed;
	const match = viewport.model.matchOf(row);
	// A sticky compact row draws its items, which a press reaches, without the semantics of its row's.
	const compact =
		row.segments.length > 1
			? {
					drop: -1,
					expanded: row.collapsible ? expanded : undefined,
					focused: -1,
					id: null,
					level: row.level,
					positionInSet: row.positionInSet,
					selected: false,
					setSize: row.setSize,
				}
			: null;
	return (
		<VirtualTreeRowView
			collapsible={row.collapsible}
			depth={sticky.depth}
			dropTarget={false}
			expanded={expanded}
			focused={false}
			height={sticky.height}
			lead={renderLead?.(row) ?? null}
			loading={row.loading}
			place={{ index, kind: 'sticky' }}
			selected={false}
			top={sticky.top}
		>
			{renderRow(row, {
				compact,
				focused: false,
				highlightedLabel: match.label,
				highlights: match.highlights,
				hovered: sticky.hovered,
				selected: false,
				sticky: true,
			})}
		</VirtualTreeRowView>
	);
}
