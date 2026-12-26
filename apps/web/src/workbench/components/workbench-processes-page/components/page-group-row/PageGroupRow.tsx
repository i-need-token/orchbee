import type * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { WorkbenchWorkspaceIcon } from '../../../workbench-workspace-icon/WorkbenchWorkspaceIcon';
import styles from './PageGroupRow.module.css';

interface PageGroupRowProps {
	/** How many rows a folded group holds, which it then says; null for one that shows them. */
	readonly count: number | null;
	/** Why nothing below is from now, as the sidebar says it of the Workspace; null where all is. */
	readonly away?: string | null | undefined;
	readonly mark: WorkbenchMachineMark | null;
	readonly name: string;
	/** Whether the group stands apart from the others, as what is no service of the person's. */
	readonly quiet?: boolean | undefined;
	/** The Workspace the group is, whose icon leads its name; left out for any other group. */
	readonly workspaceId?: string | undefined;
}

/** The heading of a group of rows: a Workspace's name, or what the rows have in common. */
export function PageGroupRow({
	away = null,
	count,
	mark,
	name,
	quiet = false,
	workspaceId,
}: PageGroupRowProps): React.ReactNode {
	return (
		<div className={styles['root']} data-quiet={quiet ? '' : undefined}>
			{workspaceId === undefined ? null : <WorkbenchWorkspaceIcon workspaceId={workspaceId} />}
			<span className={styles['name']}>{name}</span>
			{mark === null ? null : <WorkbenchMachineMarkText mark={mark} />}
			{away === null ? null : <span className={styles['away']}>{away}</span>}
			{count === null || count === 0 ? null : <span className={styles['count']}>{count}</span>}
		</div>
	);
}
