import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { VirtualTreeRowAction } from '../../../../../virtual-tree';
import type { BranchDistance } from '../../../../graph/BranchDistances';
import type { GraphColor } from '../../../../graph/graph-colors';
import type { GraphBranchRow } from '../../../../model/graphBranches';
import type { GraphPlace } from '../../../../types/git-graph-host';
import { formatGraphAge } from '../../../../utils/graph-time';
import { REFERENCE_ICONS } from '../../../../utils/reference-icons';
import { GitGraphBranchRow } from '../git-graph-branch-row/GitGraphBranchRow';
import styles from './GitGraphReferenceRow.module.css';

interface GitGraphReferenceRowProps {
	readonly branch: GraphBranchRow;
	/** The color of its line; null while the graph leaves it out. */
	readonly color: GraphColor | null;
	/** How far it and the remote branch it follows are apart; null where it follows none. */
	readonly distance: BranchDistance | null;
	/** Whether it is left out by itself, while every other branch shows. */
	readonly hidden: boolean;
	/** The time dates are told from. */
	readonly now: number;
	/** Whether it is one of the branches picked out to show alone. */
	readonly only: boolean;
	readonly onHide: () => void;
	readonly onOnly: () => void;
	readonly onShowPlace: (place: GraphPlace) => void;
	/** The other Workspace that has it checked out. */
	readonly place: GraphPlace | null;
	/** Whether some branches are picked out to show alone. */
	readonly picking: boolean;
	readonly standsOut: boolean;
}

/** How many of a Workspace's Agents show beside its branch. */
const MAXIMUM_AGENTS = 3;

/** A branch or tag in the list, with how far it is from its remote and what goes on in its Workspace. */
export function GitGraphReferenceRow({
	branch: { current, reference, usedMs },
	color,
	distance,
	hidden,
	now,
	only,
	onHide,
	onOnly,
	onShowPlace,
	picking,
	place,
	standsOut,
}: GitGraphReferenceRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { gone, kind, short } = reference;
	const { ahead, behind } = distance ?? { ahead: 0, behind: 0 };
	const pickLabel = picking ? gitGraphMessages.branchAlso : gitGraphMessages.branchOnly;
	const hideAction = picking ? null : (
		<VirtualTreeRowAction
			icon={hidden ? 'eye-closed' : 'eye'}
			label={intl.formatMessage(hidden ? gitGraphMessages.branchShow : gitGraphMessages.branchHide)}
			onRun={onHide}
		/>
	);
	return (
		<GitGraphBranchRow
			actions={
				<>
					<VirtualTreeRowAction
						icon='filter'
						label={intl.formatMessage(only ? gitGraphMessages.branchNotOnly : pickLabel)}
						onRun={onOnly}
					/>
					{hideAction}
				</>
			}
			color={color}
			current={current}
			details={
				<>
					{place === null ? null : (
						<button
							aria-label={intl.formatMessage(gitGraphMessages.branchElsewhere, {
								name: place.name,
							})}
							className={styles['place']}
							tabIndex={-1}
							type='button'
							onClick={() => onShowPlace(place)}
						>
							{place.agents.length === 0 ? (
								<ProductIcon name='worktree' />
							) : (
								place.agents
									.slice(0, MAXIMUM_AGENTS)
									.map(({ id, look }) => <AgentStateGlyph key={id} status={look} />)
							)}
						</button>
					)}
					{gone ? (
						<Tooltip>
							<TooltipTrigger
								render={
									<span
										aria-label={intl.formatMessage(gitGraphMessages.branchGone)}
										className={styles['gone']}
										role='img'
									/>
								}
							>
								<ProductIcon name='debug-disconnect' />
							</TooltipTrigger>
							<TooltipContent>{intl.formatMessage(gitGraphMessages.branchGone)}</TooltipContent>
						</Tooltip>
					) : null}
					{ahead === 0 ? null : (
						<span
							aria-label={intl.formatMessage(gitGraphMessages.branchAhead, { count: ahead })}
							className={styles['distance']}
							role='img'
						>
							<ProductIcon name='arrow-up' />
							{intl.formatNumber(ahead)}
						</span>
					)}
					{behind === 0 ? null : (
						<span
							aria-label={intl.formatMessage(gitGraphMessages.branchBehind, { count: behind })}
							className={styles['distance']}
							role='img'
						>
							<ProductIcon name='arrow-down' />
							{intl.formatNumber(behind)}
						</span>
					)}
					{only && !standsOut ? <ProductIcon name='filter' /> : null}
					{hidden && !standsOut ? <ProductIcon name='eye-closed' /> : null}
				</>
			}
			icon={REFERENCE_ICONS[kind]}
			name={reference.remote === null ? short : reference.local}
			standsOut={standsOut}
			trailing={usedMs === 0 ? null : formatGraphAge(intl, usedMs, now)}
		/>
	);
}
