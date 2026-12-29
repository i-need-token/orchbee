import {
	agentConversationComposerMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import {
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	MenuSearch,
	ProductIcon,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ConversationControl,
	ConversationControlList,
	ConversationControlOption,
} from '../../../../../../../../../../../agent-conversation-model';
import { agentName } from '../../../../../../../../utils/agentName';
import { controlValueName, modelOrigin } from '../../../../../../../../utils/control-names';
import type { ControlListActions, ShownControl } from '../../types/shown-control';
import { EffortScale } from '../effort-scale/EffortScale';
import styles from './ControlOptions.module.css';

interface ControlOptionsProps {
	readonly shown: ShownControl;
	readonly source: AgentConversationSource;
	/** Opens and closes the Agent's own list of values; null where nothing can. */
	readonly list: ControlListActions | null;
	/** Why the Agent's own list did not open, where it did not. */
	readonly refusal: { readonly reason: string | null } | null;
	/** Chooses a value; null where the Agent takes no choice from here. */
	readonly onChoose: ((control: ConversationControl, optionId: string) => void) | null;
	/** Asks the Agent to open its own list again, after it did not. */
	readonly onRetry: () => void;
}

const messages = agentConversationComposerMessages;
/** From how many models on there is a field to find one by. */
const FOUND_BY_FIELD = 6;
/** From how many models on their names alone are what the person looks for. */
const LONG_LIST = 9;

/** What an option says of choosing it now: why it cannot be chosen, or when it would count; null for nothing. */
function optionNote(
	intl: IntlShape,
	source: AgentConversationSource,
	option: ConversationControlOption,
): string | null {
	switch (option.unavailable) {
		case 'after-turn':
			return intl.formatMessage(messages.optionAfterTurn);
		case 'not-offered':
			return intl.formatMessage(messages.modeNotOffered, { agent: agentName(intl, source) });
		case null:
			return option.fromNextMessage ? intl.formatMessage(messages.optionFromNextMessage) : null;
	}
}

/**
 * What the Agent says of a model, where that tells it from the others: not what it says of several,
 * nor in a long list, whose names are what the person looks for.
 */
function modelDescription(
	options: readonly ConversationControlOption[],
	{ description, id }: ConversationControlOption,
): string | null {
	if (description === null || options.length >= LONG_LIST) return null;
	return options.some((other) => other.id !== id && other.description === description)
		? null
		: description;
}

/**
 * Values to choose from, each under Orchbee's name with a line of what it does, both in the Agent's
 * words where Orchbee has none, those the Agent cannot take now greyed with why, and one that counts
 * only from the next message saying so.
 */
function OptionRows({
	control,
	held,
	onChoose,
	onKeep,
	options,
	source,
	value,
}: {
	readonly control: Pick<ConversationControl, 'category' | 'groupLabel'>;
	/** Whether none can be chosen now, which the menu says once above them. */
	readonly held: boolean;
	/** Null where the Agent takes no choice from here. */
	readonly onChoose: ((optionId: string) => void) | null;
	/** The person chose the value already set. */
	readonly onKeep: () => void;
	readonly options: readonly ConversationControlOption[];
	readonly source: AgentConversationSource;
	/** The option that is set, or being set; empty for none. */
	readonly value: string;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<DropdownMenuRadioGroup
			value={value}
			onValueChange={(chosen) => {
				const option = options.find(({ id }) => id === chosen);
				if (option === undefined) return;
				if (option.id === value) onKeep();
				else onChoose?.(option.id);
			}}
		>
			{options.map((option) => {
				const name = controlValueName(intl, source, control, option.original);
				let description = name.description ?? option.description;
				if (description === null && option.danger) {
					description = intl.formatMessage(messages.modeAsksNothing);
				}
				const note = held ? null : optionNote(intl, source, option);
				return (
					<DropdownMenuRadioItem
						key={option.id}
						closeOnClick
						disabled={held || onChoose === null || option.unavailable !== null}
						value={option.id}
					>
						{option.danger ? <ProductIcon name='warning' size='menu-leading' /> : null}
						<span className={styles['option']}>
							{control.category === 'model' ? (
								<ModelName name={name.name} />
							) : (
								<span className={styles['optionName']} data-danger={option.danger ? '' : undefined}>
									{name.name}
								</span>
							)}
							{description === null ? null : (
								<span className={styles['description']}>{description}</span>
							)}
							{note === null ? null : <span className={styles['description']}>{note}</span>}
						</span>
					</DropdownMenuRadioItem>
				);
			})}
		</DropdownMenuRadioGroup>
	);
}

/** A model's own name, and at the row's end where it comes from, where its name in the Agent tells that. */
function ModelName({ name }: { readonly name: string }): ReactNode {
	const origin = modelOrigin(name);
	return origin === null ? (
		<span className={styles['optionName']}>{name}</span>
	) : (
		<span className={styles['model']}>
			<span className={styles['modelName']}>{name.slice(origin.length + 1)}</span>
			<span className={styles['origin']}>{origin}</span>
		</span>
	);
}

/**
 * The models as `children` shows them, found by a field that heads them once there are several. A model
 * is found by what its row says and by the Agent's own name of it: a match in what the Agent says of it
 * and the list leaves out would stand there without a reason the person can see.
 */
function FoundModels({
	children,
	control,
	options,
	source,
}: {
	readonly children: (found: readonly ConversationControlOption[], headed: boolean) => ReactNode;
	readonly control: Pick<ConversationControl, 'category' | 'groupLabel'>;
	readonly options: readonly ConversationControlOption[];
	readonly source: AgentConversationSource;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const [query, setQuery] = useState('');
	// Told by the whole list, so that a row says the same whatever is typed.
	const listed = options.map((option) => ({
		...option,
		description: modelDescription(options, option),
	}));
	if (options.length < FOUND_BY_FIELD) return children(listed, false);
	const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
	const found = listed.filter(({ description, original }) => {
		const { name } = controlValueName(intl, source, control, original);
		const said = `${name}\n${original}\n${description ?? ''}`.toLowerCase();
		return words.every((word) => said.includes(word));
	});
	return (
		<MenuSearch
			emptyLabel={found.length === 0 ? intl.formatMessage(messages.modelNoMatch) : undefined}
			label={intl.formatMessage(messages.modelSearch)}
			query={query}
			onQueryChange={setQuery}
		>
			{children(found, true)}
		</MenuSearch>
	);
}

/**
 * The Agent's own list, open or as it last was: its models, the efforts the current one can think
 * with, and below them that a choice is saved in the Agent's settings and that it has more models,
 * where so. `held` says why none can be chosen now; null where they can.
 */
function ListedValues({
	held,
	list,
	onChoose,
	onKeep,
	shown,
	source,
}: {
	readonly held: string | null;
	readonly list: ConversationControlList;
	readonly onChoose: ((optionId: string) => void) | null;
	readonly onKeep: () => void;
	readonly shown: ShownControl;
	readonly source: AgentConversationSource;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const { current, efforts, more, options, writesAgentConfig } = list;
	const { choosing, control, group } = shown;
	const agent = agentName(intl, source);
	const notes: string[] = [];
	if (more) notes.push(intl.formatMessage(messages.modelListCut, { agent }));
	if (writesAgentConfig) {
		notes.push(intl.formatMessage(agentConversationRequestsMessages.writesSettings, { agent }));
	}
	const models = (found: readonly ConversationControlOption[], headed: boolean): ReactNode => (
		<DropdownMenuGroup aria-label={headed ? group : undefined}>
			{headed ? null : <DropdownMenuLabel>{group}</DropdownMenuLabel>}
			{held === null ? null : <p className={styles['line']}>{held}</p>}
			<OptionRows
				control={control}
				held={held !== null}
				options={found}
				source={source}
				value={choosing ?? current ?? ''}
				onChoose={onChoose}
				onKeep={onKeep}
			/>
		</DropdownMenuGroup>
	);
	return (
		<>
			<FoundModels control={control} options={options} source={source}>
				{models}
			</FoundModels>
			{efforts === null && notes.length === 0 ? null : <DropdownMenuSeparator />}
			{efforts === null ? null : (
				<EffortScale
					held={held !== null}
					options={efforts === 'unread' ? null : efforts.options}
					source={source}
					value={choosing ?? (efforts === 'unread' ? '' : efforts.current)}
					onChoose={onChoose}
					onKeep={onKeep}
				/>
			)}
			{notes.map((note) => (
				<p key={note} className={styles['note']}>
					{note}
				</p>
			))}
		</>
	);
}

/**
 * What a control's menu lists: the values the Agent offers; or the Agent's own list of them, which
 * opens with the menu, shows as it last was until then, or where it never did says it is being read,
 * and where it did not open says why, with the way to ask again.
 */
export function ControlOptions({
	list,
	onChoose,
	onRetry,
	refusal,
	shown,
	source,
}: ControlOptionsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { choosing, control, group } = shown;
	const { current, options } = control;
	const choose = onChoose === null ? null : (optionId: string) => onChoose(control, optionId);
	let held: string | null = null;
	if (control.state === 'waiting') held = intl.formatMessage(messages.dealWithAbove);
	else if (control.state === 'locked') {
		held = control.lockedReason ?? intl.formatMessage(messages.controlLocked);
	}
	if (control.list !== null && control.list !== 'closed') {
		return (
			<ListedValues
				held={held}
				list={control.list}
				shown={shown}
				source={source}
				onChoose={choose}
				onKeep={() => list?.close(control)}
			/>
		);
	}
	if (options !== null) {
		const value = choosing ?? (current.kind === 'option' ? current.optionId : '');
		if (control.category === 'effort') {
			return (
				<EffortScale
					held={held !== null}
					options={options}
					source={source}
					value={value}
					onChoose={choose}
					onKeep={() => undefined}
				/>
			);
		}
		const values = (found: readonly ConversationControlOption[], headed: boolean): ReactNode => (
			<DropdownMenuGroup aria-label={headed ? group : undefined}>
				{headed ? null : <DropdownMenuLabel>{group}</DropdownMenuLabel>}
				{held === null ? null : <p className={styles['line']}>{held}</p>}
				<OptionRows
					control={control}
					held={held !== null}
					options={found}
					source={source}
					value={value}
					onChoose={choose}
					onKeep={() => undefined}
				/>
			</DropdownMenuGroup>
		);
		return control.category === 'model' ? (
			<FoundModels control={control} options={options} source={source}>
				{values}
			</FoundModels>
		) : (
			values(options, false)
		);
	}
	// The Agent opens its list as the menu opens, so until it shows the menu says it is on its way.
	let opening =
		held ?? intl.formatMessage(messages.controlNoValues, { agent: agentName(intl, source) });
	const retries = held === null && control.list !== null && list !== null && refusal !== null;
	if (held === null && control.list !== null && list !== null) {
		const failed = intl.formatMessage(messages.modelListOpenFailed);
		if (refusal === null) opening = intl.formatMessage(messages.modelListOpening);
		else if (refusal.reason === null) opening = failed;
		else
			opening = intl.formatMessage(messages.withReason, { reason: refusal.reason, text: failed });
	}
	return (
		<DropdownMenuGroup>
			<DropdownMenuLabel>{group}</DropdownMenuLabel>
			<p className={styles['line']} role='status'>
				{opening}
			</p>
			{retries ? (
				<DropdownMenuItem closeOnClick={false} onClick={onRetry}>
					<ProductIcon name='refresh' size='menu-leading' />
					{intl.formatMessage(messages.tryAgain)}
				</DropdownMenuItem>
			) : null}
		</DropdownMenuGroup>
	);
}
