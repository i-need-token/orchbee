import {
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { WorkbenchAgentStateGlyph } from '../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchActionMenuEntry } from '../../../../../../types/workbench-action-menu';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchMainAgentRowView } from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchAgentRowMenuEntry } from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import styles from './WorkspaceMainAgentLine.module.css';

interface WorkspaceMainAgentLineProps {
	/** The machine the main terminal runs on, where that differs from its Workspace's. */
	readonly mark: WorkbenchMachineMark | undefined;
	/** The Change machine entry of the main Agent row's menu, which a press on the mark opens. */
	readonly markMenu: WorkbenchActionMenuEntry | undefined;
	readonly menuEntries: readonly WorkbenchAgentRowMenuEntry[];
	readonly row: WorkbenchMainAgentRowView;
}

/**
 * Simple mode's unfolded second line: the main terminal's state glyph, or the terminal icon where it
 * runs no Agent, its name, the machine it runs on where that differs from its Workspace's, and, at
 * the line's end, its product's mark, whose tooltip names the product, as the Workspace row's
 * accessible label does, whether the Agent sets a title or not; a product without a mark is named
 * after the name in quieter text instead, unless the name is that already, as on an Agent row. A
 * right-click opens the main Agent row's menu instead of the Workspace's; a click opens the main
 * terminal, as the whole Workspace row does in simple mode, and a press on the machine mark that
 * main Agent row's Change machine list.
 */
export function WorkspaceMainAgentLine({
	mark,
	markMenu,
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
				<Tooltip>
					<TooltipTrigger render={<span className={styles['mark']} />}>
						<AgentProviderIcon agents={[main.providerId]} gradientPrefix={markPrefix} />
					</TooltipTrigger>
					<TooltipContent side='bottom'>{main.agentLabel}</TooltipContent>
				</Tooltip>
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
					{main.kind === 'agent' ? (
						<Tooltip>
							<TooltipTrigger render={<span className={styles['glyph']} />}>
								<WorkbenchAgentStateGlyph status={main.status} />
							</TooltipTrigger>
							<TooltipContent side='bottom'>
								{main.statusReason ?? main.status.status}
							</TooltipContent>
						</Tooltip>
					) : (
						<span className={styles['glyph']}>
							<ProductIcon name='terminal' />
						</span>
					)}
					<span className={styles['name']}>{name}</span>
					{mark === undefined ? null : (
						<WorkbenchMachineMarkText besideGlyph mark={mark} menu={markMenu} />
					)}
					{product}
				</ContextMenuTrigger>
				<WorkbenchActionContextMenuContent entries={menuEntries} />
			</ContextMenu>
		</span>
	);
}
