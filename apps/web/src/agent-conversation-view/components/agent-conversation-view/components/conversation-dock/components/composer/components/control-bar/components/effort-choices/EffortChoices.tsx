import { useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenuGroup,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from '@orchbee/ui/components';
import { useId, type KeyboardEvent, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ConversationControlOption,
} from '../../../../../../../../../../../agent-conversation-model';
import { controlGroupName, controlValueName } from '../../../../../../../../utils/control-names';
import styles from './EffortChoices.module.css';

interface EffortChoicesProps {
	/** Whether none can be chosen now. */
	readonly held: boolean;
	/** Null where the Agent takes no choice from here. */
	readonly onChoose: ((optionId: string) => void) | null;
	/** The person chose the effort already set. */
	readonly onKeep: () => void;
	readonly options: readonly ConversationControlOption[];
	readonly source: AgentConversationSource;
	/** The option that is set, or being set; empty for none. */
	readonly value: string;
}

/** A model's efforts, which go by the names the effort of any Agent does. */
const EFFORT = { category: 'effort', groupLabel: null } as const;

/** Moves the keys to the effort beside the one that has them; the menu's own arrows go up and down. */
function moveBeside(event: KeyboardEvent<HTMLElement>): void {
	let step = 0;
	if (event.key === 'ArrowRight') step = 1;
	else if (event.key === 'ArrowLeft') step = -1;
	if (step === 0) return;
	const levels = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
	const at = levels.findIndex((level) => level === event.target);
	const next = at === -1 ? undefined : levels[at + step];
	if (next === undefined) return;
	event.preventDefault();
	event.stopPropagation();
	next.focus();
}

/** The efforts the current model can think with, in one row of its menu. */
export function EffortChoices({
	held,
	onChoose,
	onKeep,
	options,
	source,
	value,
}: EffortChoicesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const nameId = useId();
	return (
		<DropdownMenuGroup aria-labelledby={nameId} className={styles['root']}>
			<span className={styles['name']} id={nameId}>
				{controlGroupName(intl, EFFORT)}
			</span>
			<DropdownMenuRadioGroup
				className={styles['tray']}
				value={value}
				onKeyDown={moveBeside}
				onValueChange={(chosen) => {
					const option = options.find(({ id }) => id === chosen);
					if (option === undefined) return;
					if (option.id === value) onKeep();
					else onChoose?.(option.id);
				}}
			>
				{options.map(({ id, original, unavailable }) => (
					<DropdownMenuRadioItem
						key={id}
						closeOnClick
						className={styles['level']}
						disabled={held || onChoose === null || unavailable !== null}
						value={id}
					>
						{controlValueName(intl, source, EFFORT, original).name}
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
		</DropdownMenuGroup>
	);
}
