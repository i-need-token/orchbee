import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
} from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
	ProductIcon,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { memo, useLayoutEffect, useRef, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ConversationAutoAllow,
	ConversationControl,
	ConversationUsage,
} from '../../../../../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import {
	controlGroupName,
	controlValueName,
	isPlanMode,
} from '../../../../../../utils/control-names';
import { agentName } from '../../../../../../utils/agentName';
import { contextLabel, quotaLabel } from '../../utils/usage-labels';
import { ControlMenu } from './components/control-menu/ControlMenu';
import styles from './ControlBar.module.css';
import { useControlFit } from './hooks/useControlFit';
import type { ControlListActions, ShownControl } from './types/shown-control';

interface ControlBarProps {
	readonly source: AgentConversationSource;
	readonly controls: readonly ConversationControl[];
	/** The value the person chose for each control the Agent has not yet answered for. */
	readonly switching: ReadonlyMap<string, string>;
	readonly autoAllow: ConversationAutoAllow | null;
	/** The auto-allow choice the person made that has not been applied; null for none. */
	readonly autoAllowPending: ConversationAutoAllow | null;
	readonly usage: ConversationUsage | null;
	/** The element the usage buttons open. */
	readonly usageId: string;
	readonly usageOpen: boolean;
	/** The time now, against which a quota's reset names its day. */
	readonly now: () => number;
	/** Opens and closes the Agent's own list of a control's values; null where nothing can. */
	readonly list: ControlListActions | null;
	/** Chooses a value; null where the Agent takes no choice from here. */
	readonly onChoose: ((control: ConversationControl, optionId: string) => void) | null;
	readonly onChooseAutoAllow: ((choice: ConversationAutoAllow) => void) | null;
	/** Brings the Agent's terminal to the front, to choose there; null where it cannot. */
	readonly onTerminal: (() => void) | null;
	readonly onToggleUsage: () => void;
}

const messages = agentConversationComposerMessages;

const AUTO_ALLOW_CHOICES: readonly ConversationAutoAllow[] = ['off', 'run', 'agent-type'];

const CATEGORY_ICONS: Readonly<Record<ConversationControl['category'], ProductIconName>> = {
	effort: 'thinking',
	mode: 'tools',
	model: 'agent',
};

/** The order controls go into the "More" menu: effort first, then modes, the model last. */
const COLLAPSE_ORDER: readonly ConversationControl['category'][] = ['effort', 'mode', 'model'];

function shownControl(
	intl: IntlShape,
	source: AgentConversationSource,
	control: ConversationControl,
	choosing: string | null,
): ShownControl {
	const group = controlGroupName(intl, control);
	const { current } = control;
	const option =
		current.kind === 'option'
			? control.options?.find(({ id }) => id === current.optionId)
			: undefined;
	let original: string | null;
	if (option !== undefined) original = option.original;
	else if (current.kind === 'other') original = current.name;
	else original = current.optionId;
	const danger = option?.danger ?? false;
	let label: string;
	if (choosing !== null || control.state === 'switching') {
		label = intl.formatMessage(messages.controlSwitching);
	} else if (original === null) label = intl.formatMessage(messages.controlCustom);
	else label = controlValueName(intl, source, control, original).name;
	let icon: ProductIconName | null = null;
	if (danger) icon = 'warning';
	else if (original !== null && isPlanMode(control.category, original)) icon = 'checklist';
	return { choosing, control, danger, group, icon, label };
}

/** What a control's button shows: an icon where its value is a danger or plans, the value, and a chevron. */
function TriggerFace({
	icon,
	label,
}: {
	readonly icon: ProductIconName | null;
	readonly label: string;
}): ReactNode {
	return (
		<>
			{icon === null ? null : <ProductIcon name={icon} />}
			<span className={styles['label']}>{label}</span>
			<ProductIcon name='chevron-down' size='disclosure' />
		</>
	);
}

/** Orchbee's own choice of answering the Agent's routine confirmations, in the product's words. */
function AutoAllowChoices({
	onChoose,
	source,
	value,
}: {
	readonly onChoose: ((choice: ConversationAutoAllow) => void) | null;
	readonly source: AgentConversationSource;
	readonly value: ConversationAutoAllow;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const names: Readonly<Record<ConversationAutoAllow, string>> = {
		'agent-type': intl.formatMessage(workbenchMessages.agentConfirmationAgentType, {
			agent: agentName(intl, source),
		}),
		off: intl.formatMessage(workbenchMessages.agentConfirmationOff),
		run: intl.formatMessage(workbenchMessages.agentConfirmationRun),
	};
	return (
		<DropdownMenuRadioGroup
			value={value}
			onValueChange={(chosen) => {
				const choice = AUTO_ALLOW_CHOICES.find((candidate) => candidate === chosen);
				if (choice !== undefined && choice !== value) onChoose?.(choice);
			}}
		>
			{AUTO_ALLOW_CHOICES.map((choice) => (
				<DropdownMenuRadioItem
					key={choice}
					closeOnClick
					disabled={onChoose === null}
					value={choice}
				>
					{names[choice]}
				</DropdownMenuRadioItem>
			))}
		</DropdownMenuRadioGroup>
	);
}

/** The group below the Agent's modes for Orchbee's own setting, apart from them. */
function AutoAllowGroup({
	onChoose,
	source,
	value,
}: {
	readonly onChoose: ((choice: ConversationAutoAllow) => void) | null;
	readonly source: AgentConversationSource;
	readonly value: ConversationAutoAllow;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<>
			<DropdownMenuSeparator />
			<DropdownMenuGroup>
				<DropdownMenuLabel>{intl.formatMessage(messages.autoAllowGroup)}</DropdownMenuLabel>
				<DropdownMenuSub>
					<DropdownMenuSubTrigger>
						<ProductIcon name='keyboard' size='menu-leading' />
						{intl.formatMessage(workbenchMessages.agentConfirmationMenu)}
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent>
						<AutoAllowChoices source={source} value={value} onChoose={onChoose} />
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			</DropdownMenuGroup>
		</>
	);
}

/**
 * The bar under the input box: a button for each value the Agent lets the person choose, its model,
 * effort and modes, each opening its values; a value that lets the Agent act without asking in the
 * danger color with its own icon, and the plan mode with its icon. Where the bar is too narrow, effort
 * goes into a "More" menu first, then the modes, the model last; a danger value never does. Beside
 * them, while they apply, Orchbee's auto-allow and how much context and quota the Agent used.
 */
export const ControlBar = memo(function ControlBar({
	autoAllow,
	autoAllowPending,
	controls,
	list,
	now,
	onChoose,
	onChooseAutoAllow,
	onTerminal,
	onToggleUsage,
	source,
	switching,
	usage,
	usageId,
	usageOpen,
}: ControlBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const bar = useRef<HTMLDivElement>(null);
	const measure = useRef<HTMLDivElement>(null);
	const chip = useRef<HTMLButtonElement>(null);
	const refocus = useRef<HTMLElement | null>(null);
	const shown = controls.map((control) =>
		shownControl(intl, source, control, switching.get(control.id) ?? null),
	);
	const collapse = COLLAPSE_ORDER.flatMap((category) =>
		shown
			.filter((one) => one.control.category === category && !one.danger)
			.map((one) => one.control.id),
	);
	const autoAllowValue = autoAllowPending ?? autoAllow;
	const autoAllowOn = autoAllowValue !== null && autoAllowValue !== 'off';
	// Turning auto-allow off from its chip takes the chip, and the focus in it, away; the button
	// before it keeps the focus in the bar.
	const chooseFromChip = useMemoizedFn((choice: ConversationAutoAllow) => {
		if (choice === 'off') {
			const buttons = [...(bar.current?.querySelectorAll<HTMLElement>(':scope > button') ?? [])];
			const at = chip.current === null ? -1 : buttons.indexOf(chip.current);
			refocus.current = at > 0 ? (buttons[at - 1] ?? null) : null;
		}
		onChooseAutoAllow?.(choice);
	});
	useLayoutEffect(() => {
		if (autoAllowOn) return;
		const target = refocus.current;
		refocus.current = null;
		const lost = document.activeElement === null || document.activeElement === document.body;
		if (target !== null && lost) target.focus();
	}, [autoAllowOn]);
	const context = usage?.context ?? null;
	const quota = usage?.quota ?? null;
	const showsContext = context !== null && context >= CONVERSATION_LIMITS.contextShown;
	const showsQuota = quota !== null && quota.used >= CONVERSATION_LIMITS.quotaShown;
	const more = intl.formatMessage(messages.controlMore);
	const layout = [
		...shown.map(({ label }) => label),
		autoAllowOn ? String(autoAllowPending) : '',
		showsContext ? contextLabel(intl, context) : '',
		showsQuota ? quotaLabel(intl, quota, now()) : '',
		more,
	].join('\n');
	const hidden = useControlFit(bar, measure, collapse, layout);
	// Orchbee's auto-allow sits under the Agent's modes, or under its first control where it has none.
	const host = (shown.find((one) => one.control.category === 'mode') ?? shown[0])?.control.id;
	const autoAllowGroup = (id: string): ReactNode =>
		autoAllowValue === null || id !== host ? null : (
			<AutoAllowGroup source={source} value={autoAllowValue} onChoose={onChooseAutoAllow} />
		);
	const label = (one: ShownControl): string =>
		intl.formatMessage(messages.controlLabel, { group: one.group, value: one.label });
	const folded = shown.filter(({ control }) => hidden.has(control.id));
	return (
		<div ref={bar} className={styles['root']}>
			<div ref={measure} aria-hidden className={styles['measure']} inert>
				{shown.map((one) => (
					<span key={one.control.id} className={styles['trigger']} data-control={one.control.id}>
						<TriggerFace icon={one.icon} label={one.label} />
					</span>
				))}
				<span className={styles['trigger']} data-more=''>
					<TriggerFace icon={null} label={more} />
				</span>
			</div>
			{shown
				.filter(({ control }) => !hidden.has(control.id))
				.map((one) => (
					<ControlMenu
						key={one.control.id}
						list={list}
						nested={false}
						shown={one}
						source={source}
						trigger={
							<DropdownMenuTrigger
								render={
									<button
										aria-label={label(one)}
										className={styles['trigger']}
										data-danger={one.danger ? '' : undefined}
										type='button'
									/>
								}
							>
								<TriggerFace icon={one.icon} label={one.label} />
							</DropdownMenuTrigger>
						}
						onChoose={onChoose}
						onTerminal={onTerminal}
					>
						{autoAllowGroup(one.control.id)}
					</ControlMenu>
				))}
			{folded.length === 0 ? null : (
				<DropdownMenu>
					<DropdownMenuTrigger
						render={<button aria-label={more} className={styles['trigger']} type='button' />}
					>
						<TriggerFace icon={null} label={more} />
					</DropdownMenuTrigger>
					<DropdownMenuContent aria-label={more} side='top'>
						{folded.map((one) => (
							<ControlMenu
								key={one.control.id}
								nested
								list={list}
								shown={one}
								source={source}
								trigger={
									// Opening the Agent's own list presses its keys, which only a press asks for.
									<DropdownMenuSubTrigger openOnHover={one.control.list === null}>
										<ProductIcon
											name={one.icon ?? CATEGORY_ICONS[one.control.category]}
											size='menu-leading'
										/>
										{label(one)}
									</DropdownMenuSubTrigger>
								}
								onChoose={onChoose}
								onTerminal={onTerminal}
							>
								{autoAllowGroup(one.control.id)}
							</ControlMenu>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{autoAllowOn ? (
				<DropdownMenu>
					<DropdownMenuTrigger
						render={<button ref={chip} className={styles['trigger']} data-fixed='' type='button' />}
					>
						<TriggerFace
							icon='keyboard'
							label={intl.formatMessage(
								autoAllowPending === null ? messages.autoAllowOn : messages.controlSwitching,
							)}
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						aria-label={intl.formatMessage(workbenchMessages.agentConfirmationMenu)}
						side='top'
					>
						<DropdownMenuGroup>
							<DropdownMenuLabel>{intl.formatMessage(messages.autoAllowGroup)}</DropdownMenuLabel>
							<AutoAllowChoices
								source={source}
								value={autoAllowValue}
								onChoose={onChooseAutoAllow === null ? null : chooseFromChip}
							/>
						</DropdownMenuGroup>
					</DropdownMenuContent>
				</DropdownMenu>
			) : null}
			{showsContext ? (
				<button
					aria-controls={usageOpen ? usageId : undefined}
					aria-expanded={usageOpen}
					className={styles['chip']}
					data-fixed=''
					data-warning={context >= CONVERSATION_LIMITS.contextWarning ? '' : undefined}
					type='button'
					onClick={onToggleUsage}
				>
					{contextLabel(intl, context)}
				</button>
			) : null}
			{showsQuota ? (
				<button
					aria-controls={usageOpen ? usageId : undefined}
					aria-expanded={usageOpen}
					className={styles['chip']}
					data-fixed=''
					type='button'
					onClick={onToggleUsage}
				>
					{quotaLabel(intl, quota, now())}
				</button>
			) : null}
		</div>
	);
});
