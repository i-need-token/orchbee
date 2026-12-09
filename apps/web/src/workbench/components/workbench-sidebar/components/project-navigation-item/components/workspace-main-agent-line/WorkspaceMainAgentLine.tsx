import { ContextMenu, ContextMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { WorkbenchAgentStateGlyph } from '../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchMainAgentRowView } from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchAgentRowMenuEntry } from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import styles from './WorkspaceMainAgentLine.module.css';

interface WorkspaceMainAgentLineProps {
	/** The machine the main terminal runs on, where that differs from its Workspace's. */
	readonly mark: WorkbenchMachineMark | undefined;
	readonly menuEntries: readonly WorkbenchAgentRowMenuEntry[];
	readonly row: WorkbenchMainAgentRowView;
}

/**
 * Simple mode's unfolded second line: the main terminal's state glyph, or the terminal icon where it
 * runs no Agent, its name, the machine it runs on where that differs from its Workspace's, and, at
 * the line's end, its product's mark, whether the Agent sets a title or not; a product without a
 * mark is named after the name in quieter text instead, unless the name is that already, as on an
 * Agent row. Nothing on it has a tooltip. A right-click opens the main Agent row's menu instead of
 * the Workspace's; a click opens the main terminal, as the whole Workspace row does in simple mode.
 */
export function WorkspaceMainAgentLine({
	mark,
	menuEntries,
	row,
}: WorkspaceMainAgentLineProps): ReactNode {
	const { main } = row;
	const markPrefix = useId();
	let name: string;
	let product: ReactNode = null;
	if (main.kind === 'terminal') {
		name = main.title;
	} else {
		// An untitled Agent's name is its product's, so the line names the product once; the mark shows
		// whether the Agent sets a title or not, as on an Agent row.
		name = main.titleLabel === '' ? main.agentLabel : main.titleLabel;
		if (hasAgentProductMark(main.providerId)) {
			product = (
				<span className={styles['mark']}>
					<AgentProviderIcon agents={[main.providerId]} gradientPrefix={markPrefix} />
				</span>
			);
		} else if (main.titleLabel !== '') {
			product = <span className={styles['provider']}>{main.agentLabel}</span>;
		}
	}
	return (
		// The Workspace row's own menu stays closed while this line's opens.
		<span className={styles['host']} onContextMenu={(event) => event.stopPropagation()}>
			<ContextMenu>
				<ContextMenuTrigger
					render={
						<span
							className={styles['line']}
							data-current={row.current || undefined}
							data-slot='workbench-workspace-main-agent'
						/>
					}
				>
					<span className={styles['glyph']}>
						{main.kind === 'agent' ? (
							<WorkbenchAgentStateGlyph status={main.status} />
						) : (
							<ProductIcon name='terminal' />
						)}
					</span>
					<span className={styles['name']}>{name}</span>
					{mark === undefined ? null : <WorkbenchMachineMarkText besideGlyph mark={mark} />}
					{product}
				</ContextMenuTrigger>
				<WorkbenchActionContextMenuContent entries={menuEntries} />
			</ContextMenu>
		</span>
	);
}
