import * as React from 'react';

import type { TreeViewport } from '../../layout/TreeViewport';
import type {
	VirtualTreeRowLeadRenderer,
	VirtualTreeRowRenderer,
} from '../../types/virtual-tree-row-renderer';
import { VirtualTreeSlot } from '../virtual-tree-slot/VirtualTreeSlot';

interface VirtualTreeControlsProps<K, T> {
	readonly viewport: TreeViewport<K, T>;
	readonly treeId: string;
	readonly renderLead: VirtualTreeRowLeadRenderer<K, T> | undefined;
	readonly renderRow: VirtualTreeRowRenderer<K, T>;
}

/** The rows that hold their own controls, each in an element that it keeps while it is in sight. */
export function VirtualTreeControls<K, T>({
	renderLead,
	renderRow,
	treeId,
	viewport,
}: VirtualTreeControlsProps<K, T>): React.ReactNode {
	const keys = React.useSyncExternalStore(viewport.subscribe, () => viewport.controlKeys);
	return keys.map((key) => (
		<VirtualTreeSlot
			key={key}
			renderLead={renderLead}
			renderRow={renderRow}
			slot={{ control: key }}
			treeId={treeId}
			viewport={viewport}
		/>
	));
}
