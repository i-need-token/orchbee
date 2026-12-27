import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import type { WorkbenchMainAgentRowView } from '../../../../../../types/workbench-agent-overview';
import styles from './WorkspaceMainAgentLine.module.css';

interface WorkspaceMainAgentLineProps {
	readonly row: WorkbenchMainAgentRowView;
}

/**
 * A folded Workspace's line for its one main Agent row without sub-Agents: the main terminal's state
 * glyph, or the terminal icon where it runs no Agent, and what names it, as on its own row. It is no
 * target and has no tooltip or menu of its own: a press or a right-click on it is one on the
 * Workspace row.
 */
export function WorkspaceMainAgentLine({ row: { main } }: WorkspaceMainAgentLineProps): ReactNode {
	let name: string;
	if (main.kind === 'terminal') name = main.title;
	else name = main.titleLabel === '' ? main.agentLabel : main.titleLabel;
	return (
		<span className={styles['line']} data-slot='workbench-workspace-main-agent'>
			<span className={styles['glyph']}>
				{main.kind === 'agent' ? (
					<AgentStateGlyph status={main.status} />
				) : (
					<ProductIcon name='terminal' />
				)}
			</span>
			<span className={styles['name']}>{name}</span>
		</span>
	);
}
