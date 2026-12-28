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
import {
	memo,
	useImperativeHandle,
	useRef,
	useState,
	type ReactNode,
	type Ref,
	type RefObject,
} from 'react';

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
	isOwnEffort,
	isPlanMode,
	modelAlone,
	modelOrigin,
} from '../../../../../../utils/control-names';
import { agentName } from '../../../../../../utils/agentName';
import { useMenuFocus } from '../../hooks/useMenuFocus';
import { contextFace, quotaLabel } from '../../utils/usage-labels';
import { ControlMenu, type ControlMenuHandle } from './components/control-menu/ControlMenu';
import { ControlOptions } from './components/control-options/ControlOptions';
import { UsageButton } from './components/usage-button/UsageButton';
import { UsageFace } from './components/usage-face/UsageFace';
import styles from './ControlBar.module.css';
import { useControlFit } from './hooks/useControlFit';
import type { ControlListActions, ShownControl } from './types/shown-control';
import type { UsageShown } from './types/usage-shown';
import { choosingValue } from './utils/choosingValue';

/** What the bar lets the input box do with it. */
export interface ControlBarHandle {
	/** Opens the model's menu, or the "More" menu that holds it; false where there is no model to choose. */
	readonly openModel: () => boolean;
	/** Opens what the Agent used, for a command typed in the box, which gets the keys back after it. */
	readonly openUsage: () => void;
}

interface ControlBarProps {
	readonly ref?: Ref<ControlBarHandle> | undefined;
	readonly source: AgentConversationSource;
	readonly controls: readonly ConversationControl[];
	/** The value the person chose for each control the Agent has not yet answered for. */
	readonly switching: ReadonlyMap<string, string>;
	readonly autoAllow: ConversationAutoAllow | null;
	/** The auto-allow choice the person made that has not been applied; null for none. */
	readonly autoAllowPending: ConversationAutoAllow | null;
	readonly usage: ConversationUsage | null;
	/** What the usage button opens. */
	readonly usageDetails: ReactNode;
	readonly usageOpen: boolean;
	/** The time now, against which a quota's reset names its day. */
	readonly now: () => number;
	/** Opens and closes the Agent's own list of a control's values; null where nothing can. */
	readonly list: ControlListActions | null;
	/** Chooses a value; null where the Agent takes no choice from here. */
	readonly onChoose: ((control: ConversationControl, optionId: string) => void) | null;
	readonly onChooseAutoAllow: ((choice: ConversationAutoAllow) => void) | null;
	readonly onUsageOpen: (open: boolean) => void;
	/** Where the keys go once a value is chosen, as the person goes on writing the message. */
	readonly focusAfter: RefObject<HTMLElement | null>;
}

const messages = agentConversationComposerMessages;

const AUTO_ALLOW_CHOICES: readonly ConversationAutoAllow[] = ['off', 'run', 'agent-type'];

const CATEGORY_ICONS: Readonly<Record<ConversationControl['category'], ProductIconName>> = {
	effort: 'thinking',
	mode: 'tools',
	model: 'agent',
};

/** What the parts of a button that go before the button does are known by, where the bar measures. */
const FIGURE = 'orchbee/context-share';
const SUFFIX = 'orchbee/model-effort';

/** The order the bar shows the controls in, from its start: the modes, then the model. */
const BAR_ORDER: readonly ConversationControl['category'][] = ['mode', 'effort', 'model'];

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
	let original: string | null = null;
	if (option !== undefined) original = option.original;
	else if (current.kind === 'other') original = current.name;
	else if (current.kind === 'option') original = current.optionId;
	const danger = option?.danger ?? false;
	const coming = choosing === null ? null : choosingValue(control, choosing);
	const switches = coming === null && (choosing !== null || control.state === 'switching');
	const value = coming ?? original;
	let label: string;
	if (switches) label = intl.formatMessage(messages.controlSwitching);
	else if (coming === null && current.kind === 'untold') label = group;
	else if (value === null) label = intl.formatMessage(messages.controlCustom);
	else label = controlValueName(intl, source, control, value).name;
	const alone = control.category === 'model' && value !== null ? modelAlone(value) : label;
	// Where the model comes from stands in its menu; the button has the model's own name.
	const origin = control.category === 'model' ? modelOrigin(alone) : null;
	const own = (name: string): string =>
		origin !== null && name.startsWith(alone) ? name.slice(origin.length + 1) : name;
	const brief = own(label.startsWith(alone) ? alone : label);
	let icon: ProductIconName | null = null;
	if (danger) icon = 'warning';
	else if (original !== null && isPlanMode(control.category, original)) icon = 'checklist';
	const plain = original !== null && isOwnEffort(control.category, original);
	return { brief, choosing, control, danger, group, icon, label: own(label), plain };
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
			<span className={styles['chevron']}>
				<ProductIcon name='chevron-down' size='disclosure' />
			</span>
		</>
	);
}

/** What Orchbee's own answering of the Agent's routine confirmations is set to, in the product's words. */
function autoAllowName(
	intl: IntlShape,
	source: AgentConversationSource,
	choice: ConversationAutoAllow,
): string {
	switch (choice) {
		case 'agent-type':
			return intl.formatMessage(workbenchMessages.agentConfirmationAgentType, {
				agent: agentName(intl, source),
			});
		case 'off':
			return intl.formatMessage(workbenchMessages.agentConfirmationOff);
		case 'run':
			return intl.formatMessage(workbenchMessages.agentConfirmationRun);
	}
}

/** Orchbee's own choice of answering the Agent's routine confirmations. */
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
					{autoAllowName(intl, source, choice)}
				</DropdownMenuRadioItem>
			))}
		</DropdownMenuRadioGroup>
	);
}

/** The row below the Agent's modes for Orchbee's own setting, with what it is set to at its end. */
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
			<DropdownMenuSub>
				<DropdownMenuSubTrigger>
					<ProductIcon name='keyboard' size='menu-leading' />
					<span className={styles['rowName']}>
						{intl.formatMessage(workbenchMessages.agentConfirmationMenu)}
					</span>
					<span className={styles['rowValue']}>{autoAllowName(intl, source, value)}</span>
				</DropdownMenuSubTrigger>
				<DropdownMenuSubContent>
					<AutoAllowChoices source={source} value={value} onChoose={onChoose} />
				</DropdownMenuSubContent>
			</DropdownMenuSub>
		</>
	);
}

/**
 * The controls along the bottom of the input box: from its start, a button for each of the Agent's
 * modes; at its end, next to sending, how much of its context the conversation takes, with the
 * person's quota once that runs low, and the Agent's model, with the effort the model thinks with
 * after its name. Each opens its values, the effort's below the model's; a value that lets the Agent
 * act without asking is in the danger color with its own icon, and the plan mode has its icon. Where
 * the bar is too narrow, the share beside the context's ring goes first and the model's button drops
 * the effort next, then the modes go into a "More" menu, the model last; a danger value never does. A
 * value the Agent has not told leaves its button at the setting's name, and a model just chosen shows
 * at once, muted until the Agent has it. Orchbee's auto-allow, while it is on, sits after the modes.
 */
export const ControlBar = memo(function ControlBar({
	autoAllow,
	autoAllowPending,
	controls,
	focusAfter,
	list,
	now,
	onChoose,
	onChooseAutoAllow,
	onUsageOpen,
	ref,
	source,
	switching,
	usage,
	usageDetails,
	usageOpen,
}: ControlBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const bar = useRef<HTMLDivElement>(null);
	const measure = useRef<HTMLDivElement>(null);
	const menus = useRef(new Map<string, ControlMenuHandle>());
	const focus = useMenuFocus(focusAfter);
	const [moreOpen, setMoreOpen] = useState(false);
	const shown = BAR_ORDER.flatMap((category) =>
		controls
			.filter((control) => control.category === category)
			.map((control) => shownControl(intl, source, control, switching.get(control.id) ?? null)),
	);
	const model = shown.find(({ control }) => control.category === 'model');
	// The effort shows after the model's name, and its values below the model's, where both are.
	const effort =
		model === undefined ? undefined : shown.find(({ control }) => control.category === 'effort');
	const bars = shown.filter((one) => one !== effort);
	const whole = (one: ShownControl): string =>
		one !== model || effort === undefined || effort.plain
			? one.label
			: intl.formatMessage(messages.controlModelEffort, { effort: effort.label, model: one.label });
	const suffix = model === undefined ? '' : whole(model).slice(model.brief.length);
	const collapse = [
		FIGURE,
		SUFFIX,
		...bars
			.filter((one) => one.control.category === 'mode' && !one.danger)
			.map((one) => one.control.id),
		...bars
			.filter((one) => one.control.category !== 'mode' && !one.danger)
			.map((one) => one.control.id),
	];
	const autoAllowValue = autoAllowPending ?? autoAllow;
	const autoAllowOn = autoAllowValue !== null && autoAllowValue !== 'off';
	const context = usage?.context ?? null;
	const quota = usage?.quota ?? null;
	const face = context === null ? null : contextFace(intl, context);
	const lowQuota =
		quota !== null && quota.used >= CONVERSATION_LIMITS.quotaShown
			? quotaLabel(intl, quota, now())
			: null;
	const used: UsageShown | null =
		face === null && lowQuota === null
			? null
			: {
					context: face,
					quota: lowQuota,
					warning: face !== null && (face.share ?? 0) >= CONVERSATION_LIMITS.contextWarning,
				};
	const more = intl.formatMessage(messages.controlMore);
	const layout = [
		...shown.map(({ label }) => label),
		autoAllowOn ? String(autoAllowPending) : '',
		face?.figure ?? '',
		lowQuota ?? '',
		more,
	].join('\n');
	const hidden = useControlFit(bar, measure, collapse, layout);
	// Orchbee's auto-allow sits under the Agent's modes, or under its first control where it has none.
	const host = (bars.find((one) => one.control.category === 'mode') ?? bars[0])?.control.id;
	const autoAllowGroup = (id: string): ReactNode =>
		autoAllowValue === null || id !== host ? null : (
			<AutoAllowGroup source={source} value={autoAllowValue} onChoose={onChooseAutoAllow} />
		);
	// Where the Agent's own list opens with the menu, that tells the efforts.
	const effortGroup = (id: string): ReactNode =>
		effort === undefined || id !== model?.control.id || effort.control.options === null ? null : (
			<>
				<DropdownMenuSeparator />
				<ControlOptions
					list={null}
					refusal={null}
					shown={effort}
					source={source}
					onChoose={onChoose}
					onRetry={() => undefined}
				/>
			</>
		);
	const label = (one: ShownControl): string =>
		one.label === one.group
			? one.group
			: intl.formatMessage(messages.controlLabel, { group: one.group, value: one.label });
	const triggerLabel = (one: ShownControl): string =>
		one === model && effort !== undefined
			? intl.formatList([label(one), label(effort)], { style: 'narrow', type: 'conjunction' })
			: label(one);
	const folded = bars.filter(({ control }) => hidden.has(control.id));
	const register = (id: string) => (handle: ControlMenuHandle | null) => {
		if (handle === null) menus.current.delete(id);
		else menus.current.set(id, handle);
	};
	useImperativeHandle(
		ref,
		() => ({
			openModel: () => {
				if (model === undefined) return false;
				const menu = menus.current.get(model.control.id);
				if (menu !== undefined && !hidden.has(model.control.id)) menu.open();
				else {
					focus.openedFromBox();
					setMoreOpen(true);
				}
				return true;
			},
			openUsage: () => {
				focus.openedFromBox();
				onUsageOpen(true);
			},
		}),
		[focus, hidden, model, onUsageOpen],
	);
	const menuOf = (one: ShownControl, trigger: ReactNode, nested: boolean): ReactNode => (
		<ControlMenu
			key={one.control.id}
			ref={nested ? undefined : register(one.control.id)}
			align={one.control.category === 'mode' ? 'start' : 'end'}
			focus={focus}
			list={list}
			nested={nested}
			shown={one}
			source={source}
			trigger={trigger}
			onChoose={onChoose}
		>
			{effortGroup(one.control.id)}
			{autoAllowGroup(one.control.id)}
		</ControlMenu>
	);
	const autoAllowChip = autoAllowOn ? (
		<DropdownMenu onOpenChange={focus.onOpenChange}>
			<DropdownMenuTrigger
				render={<button className={styles['trigger']} data-fixed='' type='button' />}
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
				finalFocus={focus.finalFocus}
				side='top'
			>
				<DropdownMenuGroup>
					<DropdownMenuLabel>
						{intl.formatMessage(workbenchMessages.agentConfirmationMenu)}
					</DropdownMenuLabel>
					<AutoAllowChoices source={source} value={autoAllowValue} onChoose={onChooseAutoAllow} />
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	) : null;
	const modes = bars.filter(({ control }) => control.category === 'mode');
	const rest = bars.filter(({ control }) => control.category !== 'mode');
	const button = (one: ShownControl): ReactNode =>
		hidden.has(one.control.id)
			? null
			: menuOf(
					one,
					<DropdownMenuTrigger
						render={
							<button
								aria-busy={one.choosing === null ? undefined : true}
								aria-label={triggerLabel(one)}
								className={styles['trigger']}
								data-choosing={one.choosing === null ? undefined : ''}
								data-danger={one.danger ? '' : undefined}
								type='button'
							/>
						}
					>
						<TriggerFace icon={one.icon} label={hidden.has(SUFFIX) ? one.brief : whole(one)} />
					</DropdownMenuTrigger>,
					false,
				);
	return (
		<div ref={bar} className={styles['root']}>
			<div ref={measure} aria-hidden className={styles['measure']} inert>
				{bars.map((one) => (
					<span key={one.control.id} className={styles['trigger']} data-control={one.control.id}>
						<TriggerFace icon={one.icon} label={one.brief} />
					</span>
				))}
				<span className={styles['label']} data-control={SUFFIX}>
					{suffix}
				</span>
				{used === null ? null : (
					<span data-fixed=''>
						<UsageFace roomy={false} shown={used} />
					</span>
				)}
				{face === null || face.share === null ? null : (
					<span className={styles['figure']} data-control={FIGURE}>
						{face.figure}
					</span>
				)}
				<span className={styles['trigger']} data-more=''>
					<TriggerFace icon={null} label={more} />
				</span>
			</div>
			{modes.map(button)}
			{autoAllowChip}
			{folded.length === 0 ? null : (
				<DropdownMenu
					open={moreOpen}
					onOpenChange={(open, details) => {
						focus.onOpenChange(open, details);
						setMoreOpen(open);
					}}
				>
					<DropdownMenuTrigger
						render={<button aria-label={more} className={styles['trigger']} type='button' />}
					>
						<TriggerFace icon={null} label={more} />
					</DropdownMenuTrigger>
					<DropdownMenuContent aria-label={more} finalFocus={focus.finalFocus} side='top'>
						{folded.map((one) =>
							menuOf(
								one,
								// Opening the Agent's own list presses its keys, which only a press asks for.
								<DropdownMenuSubTrigger openOnHover={one.control.list === null}>
									<ProductIcon
										name={one.icon ?? CATEGORY_ICONS[one.control.category]}
										size='menu-leading'
									/>
									{triggerLabel(one)}
								</DropdownMenuSubTrigger>,
								true,
							),
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			<div className={styles['end']}>
				<UsageButton
					bar={bar}
					focus={focus}
					open={usageOpen}
					roomy={!hidden.has(FIGURE)}
					shown={used}
					onOpenChange={onUsageOpen}
				>
					{usageDetails}
				</UsageButton>
				{rest.map(button)}
			</div>
		</div>
	);
});
