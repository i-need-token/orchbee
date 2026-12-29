import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import type { WorkbenchSidebarRowEnd } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchMainAgentRowView } from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { useAgentStateClock } from '../../../../hooks/useAgentStateClock';
import { WorkspaceAgentEnd } from '../workspace-agent-end/WorkspaceAgentEnd';
import styles from './WorkspaceMainAgentLine.module.css';

interface WorkspaceMainAgentLineProps {
	/** The machine the main terminal runs on where that is not this computer. */
	readonly machine: WorkbenchMachineMark | null;
	readonly row: WorkbenchMainAgentRowView;
	/** What the person has every Agent row show at its end, and so this line, which stands for one. */
	readonly rowEnd: WorkbenchSidebarRowEnd;
}

/**
 * A folded Workspace's line for its one main Agent row without sub-Agents: the main terminal's state
 * glyph, or the terminal icon where it runs no Agent, what names it, and what the rows show at their
 * end, as on its own row. It is no target and has no tooltip or menu of its own: a press or a
 * right-click on it is one on the Workspace row.
 */
export function WorkspaceMainAgentLine({
	machine,
	row: { main },
	rowEnd,
}: WorkspaceMainAgentLineProps): ReactNode {
	const clock = useAgentStateClock();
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
			<WorkspaceAgentEnd clock={clock} machine={machine} row={main} shown={rowEnd} />
		</span>
	);
}
