import { useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from '@orchbee/ui/components';
import {
	useState,
	type CSSProperties,
	type FocusEvent,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
} from 'react';

import type {
	AgentConversationSource,
	ConversationControlOption,
} from '../../../../../../../../../../../agent-conversation-model';
import { controlGroupName, controlValueName } from '../../../../../../../../utils/control-names';
import styles from './EffortScale.module.css';

interface EffortScaleProps {
	/** Whether none can be chosen now. */
	readonly held: boolean;
	/** Null where the Agent takes no choice from here. */
	readonly onChoose: ((optionId: string) => void) | null;
	/** The person chose the effort already set. */
	readonly onKeep: () => void;
	/** From the least effort to the most; null until the Agent tells which there are. */
	readonly options: readonly ConversationControlOption[] | null;
	readonly source: AgentConversationSource;
	/** The option that is set, or being set; empty for none. */
	readonly value: string;
}

/** A model's efforts, which go by the names the effort of any Agent does. */
const EFFORT = { category: 'effort', groupLabel: null } as const;

/** The step an event of the scale is at; null for none. */
function stepAt(target: EventTarget): HTMLElement | null {
	return target instanceof Element ? target.closest<HTMLElement>('[data-effort]') : null;
}

/** Moves the keys to the step beside the one that has them; the menu's own arrows go up and down. */
function moveBeside(event: KeyboardEvent<HTMLElement>): void {
	let step = 0;
	if (event.key === 'ArrowRight') step = 1;
	else if (event.key === 'ArrowLeft') step = -1;
	if (step === 0) return;
	const steps = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
	const at = steps.findIndex((one) => one === event.target);
	const next = at === -1 ? undefined : steps[at + step];
	if (next === undefined) return;
	event.preventDefault();
	event.stopPropagation();
	next.focus();
}

/**
 * How hard the current model thinks, on a scale of the efforts it can: a line filled up to the one that
 * is set, each step with its name under it, and below them what the step that is pointed at, or else
 * the one that is set, is good for. The knob follows the pointer while the mouse holds it. Until the
 * Agent tells the efforts, their room is kept.
 */
export function EffortScale({
	held,
	onChoose,
	onKeep,
	options: told,
	source,
	value,
}: EffortScaleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [aimed, setAimed] = useState<string | null>(null);
	/** The step the mouse was pressed on, for as long as it is held. */
	const [pressed, setPressed] = useState<string | null>(null);
	const options = told ?? [];
	const set = options.findIndex(({ id }) => id === value);
	const aim = options.findIndex(({ id }) => id === aimed);
	const at = pressed !== null && aim !== -1 ? aim : set;
	const meant = options[aim] ?? options[set];
	const says =
		meant === undefined ? null : controlValueName(intl, source, EFFORT, meant.original).description;
	// The menu gives the step under the mouse the keys, as it does the one an arrow goes to.
	const follow = ({ target }: FocusEvent<HTMLElement>): void => {
		setAimed(stepAt(target)?.dataset['effort'] ?? null);
	};
	const press = ({ button, pointerType, target }: PointerEvent<HTMLElement>): void => {
		if (pointerType !== 'mouse' || button !== 0) return;
		setPressed(stepAt(target)?.dataset['effort'] ?? null);
	};
	const release = ({ target }: PointerEvent<HTMLElement>): void => {
		const step = stepAt(target);
		setPressed(null);
		// Let go on the step it was pressed on, the mouse clicks that one itself.
		if (pressed !== null && step?.dataset['effort'] !== pressed) step?.click();
	};
	const leave = (): void => {
		setAimed(null);
		setPressed(null);
	};
	return (
		<DropdownMenuGroup className={styles['root']}>
			<DropdownMenuLabel className={styles['name']}>
				{controlGroupName(intl, EFFORT)}
			</DropdownMenuLabel>
			<DropdownMenuRadioGroup
				className={styles['scale']}
				style={
					{
						'--ob-comp-agent-conversation-effort-at': Math.max(0, at),
						'--ob-comp-agent-conversation-effort-step': `${String(100 / Math.max(1, options.length))}%`,
					} satisfies CSSProperties
				}
				value={value}
				onBlur={() => setAimed(null)}
				onFocus={follow}
				onKeyDown={moveBeside}
				onPointerDown={press}
				onPointerLeave={leave}
				onPointerUp={release}
				onValueChange={(chosen) => {
					const option = options.find(({ id }) => id === chosen);
					if (option === undefined) return;
					if (option.id === value) onKeep();
					else onChoose?.(option.id);
				}}
			>
				<span aria-hidden className={styles['line']} />
				{at === -1 ? null : (
					<>
						<span aria-hidden className={styles['filled']} />
						<span aria-hidden className={styles['knob']} />
					</>
				)}
				{options.map(({ id, original, unavailable }, index) => (
					<DropdownMenuRadioItem
						key={id}
						closeOnClick
						className={styles['step']}
						data-effort={id}
						data-passed={index <= at ? '' : undefined}
						disabled={held || onChoose === null || unavailable !== null}
						value={id}
					>
						<span aria-hidden className={styles['mark']} />
						{controlValueName(intl, source, EFFORT, original).name}
					</DropdownMenuRadioItem>
				))}
			</DropdownMenuRadioGroup>
			<p className={styles['says']}>{says}</p>
		</DropdownMenuGroup>
	);
}
