import { ProductIcon } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchMainAgentRowView } from '../../../../../../types/workbench-agent-overview';
import styles from './WorkspaceMainAgentLine.module.css';

interface WorkspaceMainAgentLineProps {
	/** The machine the main terminal runs on, where that differs from its Workspace's. */
	readonly mark: WorkbenchMachineMark | undefined;
	readonly row: WorkbenchMainAgentRowView;
}

/**
 * A folded Workspace's line for its one main Agent row without sub-Agents: the main terminal's state
 * glyph, or the terminal icon where it runs no Agent, and its name, and at the line's end its
 * product's mark, whether the Agent sets a title or not, with the machine it runs
 * on just before it where that differs from its Workspace's, as `@` alone until the Workspace row
 * is current, under the pointer or focused; a product without a mark is named after the name in
 * quieter text instead, unless the name is that already. It is no target and has no
 * tooltip or menu of its own: a press or a right-click on it is one on the Workspace row.
 */
export function WorkspaceMainAgentLine({ mark, row }: WorkspaceMainAgentLineProps): ReactNode {
	const { main } = row;
	const markPrefix = useId();
	let name: string;
	let provider: ReactNode = null;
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
			provider = <span className={styles['provider']}>{main.agentLabel}</span>;
		}
	}
	return (
		<span
			className={styles['line']}
			data-current={row.current || undefined}
			data-slot='workbench-workspace-main-agent'
		>
			<span className={styles['glyph']}>
				{main.kind === 'agent' ? (
					<AgentStateGlyph status={main.status} />
				) : (
					<ProductIcon name='terminal' />
				)}
			</span>
			<span className={styles['name']}>{name}</span>
			{provider}
			{mark === undefined ? null : (
				<WorkbenchMachineMarkText besideGlyph folds lineEnd mark={mark} />
			)}
			{product}
		</span>
	);
}
