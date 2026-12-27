import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import { AgentStateGlyph, type AgentStateLook } from '../../../../../agent-state-glyph';
import { navigationMenuAriaKeyShortcuts } from '../../../../utils/navigation-menu-shortcuts';

import styles from './RailScopeButton.module.css';

interface RailScopeButtonProps {
	readonly children: React.ReactNode;
	/** Whether the chooser of its icon stands beside it. */
	readonly choosingIcon?: boolean | undefined;
	/** On the raised tile, whether the list it shows and hides is open. */
	readonly expanded: boolean | undefined;
	/** What it has the Sidebar list, with the state its mark shows. */
	readonly label: string;
	/** Whether the rail's menu is open and about it. */
	readonly menuOpen: boolean;
	readonly onPress: () => void;
	/** The pointer or the focus came to it, so its menu may follow. */
	readonly onReach?: (() => void) | undefined;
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
	choosingIcon,
	expanded,
	label,
	menuOpen,
	onPress,
	onReach,
	pressed,
	projectId,
	slot,
	state,
	tooltip,
}: RailScopeButtonProps): React.ReactNode {
	const button = (
		<button
			aria-expanded={expanded}
			aria-keyshortcuts={navigationMenuAriaKeyShortcuts}
			aria-label={label}
			aria-pressed={pressed}
			className={styles['root']}
			data-choosing-icon={choosingIcon || undefined}
			data-menu-open={menuOpen || undefined}
			data-rail-project={projectId}
			data-slot={slot}
			type='button'
			onClick={onPress}
			onFocus={onReach}
			onPointerEnter={onReach}
		/>
	);
	return (
		<Tooltip disabled={tooltip === undefined || menuOpen}>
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
