import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import { AgentStateGlyph, type AgentStateLook } from '../../../../../agent-state-glyph';

import styles from './RailScopeButton.module.css';

interface RailScopeButtonProps {
	readonly children: React.ReactNode;
	/** On the raised tile, whether the list it shows and hides is open. */
	readonly expanded: boolean | undefined;
	/** What it has the Sidebar list, with the state its mark shows. */
	readonly label: string;
	readonly onPress: () => void;
	/** What the Sidebar lists is this one's: the rail's one raised place. */
	readonly pressed: boolean;
	/** The Project it stands for, by which its card finds it; absent on the mark. */
	readonly projectId?: string | undefined;
	readonly slot: string;
	/** The state its Agents ask for the person with; null while none does. */
	readonly state: AgentStateLook | null;
	/** What names it under the pointer; absent where a card does. */
	readonly tooltip?: string | undefined;
}

/** One choice of what the Sidebar lists: a slot of the rail around the mark or a Project's tile. */
export function RailScopeButton({
	children,
	expanded,
	label,
	onPress,
	pressed,
	projectId,
	slot,
	state,
	tooltip,
}: RailScopeButtonProps): React.ReactNode {
	const button = (
		<button
			aria-expanded={expanded}
			aria-label={label}
			aria-pressed={pressed}
			className={styles['root']}
			data-rail-project={projectId}
			data-slot={slot}
			type='button'
			onClick={onPress}
		/>
	);
	return (
		<Tooltip disabled={tooltip === undefined}>
			<TooltipTrigger render={button}>
				<span className={styles['tile']}>
					{children}
					{state === null ? null : (
						<span className={styles['state']}>
							<AgentStateGlyph status={state} />
						</span>
					)}
				</span>
			</TooltipTrigger>
			<TooltipContent side='right'>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
