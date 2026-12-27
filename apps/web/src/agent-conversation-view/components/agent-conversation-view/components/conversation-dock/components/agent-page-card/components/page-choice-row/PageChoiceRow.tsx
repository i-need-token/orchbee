import { agentConversationPageMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button, Checkbox, ProductIcon, Switch } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	AgentPage,
	AgentPageAction,
	AgentPageChoice,
	AgentPageStep,
} from '../../../../../../../../../agent-conversation-model';
import { BusyIcon } from '../../../../../busy-icon/BusyIcon';
import { LineAction } from '../../../line-action/LineAction';
import {
	actionIcon,
	choiceActions,
	closesByBack,
	isAt,
	opensMore,
	takesAway,
} from '../../utils/page-actions';
import type { PageChoice, PageMessage } from '../../types/page-layout';
import {
	actionWords,
	addingWords,
	ageText,
	choiceText,
	markWords,
	valueText,
} from '../../utils/page-words';
import styles from './PageChoiceRow.module.css';

interface PageChoiceRowProps {
	readonly page: AgentPage;
	readonly choice: PageChoice;
	/** Whether what stands beside the choices describes them, which then stands under each. */
	readonly described: boolean;
	/** Whether the open choice above offers it, which pressing it takes. */
	readonly offered: boolean;
	/** The step under way; null for none. */
	readonly running: AgentPageStep | null;
	readonly run: (step: AgentPageStep) => void;
	/** What shows below it once it is open. */
	readonly children: ReactNode;
}

const messages = agentConversationPageMessages;

/** The choice a step under way is on; null for a step on the page itself, or none. */
function steppedOn(step: AgentPageStep | null): AgentPageChoice | null {
	return step?.kind === 'press' ? step.row : null;
}

/** What the page tells of a message of the person's: when it went, and what was changed for it. */
function messageWords(intl: IntlShape, { age, changed, kept }: PageMessage): string {
	const words: string[] = [];
	if (age !== null) words.push(ageText(intl, age));
	if (changed !== null) words.push(intl.formatMessage(messages.messageChanged, changed));
	if (!kept) words.push(intl.formatMessage(messages.messageCleared));
	return words.join(' · ');
}

/** What became of a file to review, how a server stands, or a plugin that is installed, as an icon. */
function ChoiceState({
	ending,
	state,
}: {
	/** Whether it stands at the row's end, in the column of the rows' actions. */
	readonly ending: boolean;
	readonly state: NonNullable<PageChoice['state']>;
}): ReactNode {
	const intl = useOrchbeeIntl();
	// These two stand in words beside the name as well.
	if (state === 'starting') return <BusyIcon />;
	if (state === 'off') {
		return (
			<span className={styles['icon']}>
				<ProductIcon name='circle-outline' />
			</span>
		);
	}
	const good = state === 'approved' || state === 'installed' || state === 'up';
	return (
		<span
			aria-label={intl.formatMessage(markWords(state))}
			className={styles['icon']}
			data-ending={ending ? '' : undefined}
			data-good={good}
			role='img'
		>
			<ProductIcon name={good ? 'check' : 'close'} />
		</span>
	);
}

/**
 * A choice of one of the Agent's pages, as a row to press, with what else it takes at its end, as
 * icons but for a decision, which stands there in words, and below it, once open, what the Agent says
 * of it and what it offers. One that is on or off has a switch, or a box to tick where pressing the
 * row does the same.
 */
export function PageChoiceRow({
	children,
	choice,
	described,
	offered,
	page,
	run,
	running,
}: PageChoiceRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { beside, press, toggle } = choiceActions(page, choice);
	const { at, checked, options, state, value } = choice;
	const take = (action: AgentPageAction): void => {
		run({ key: action.key, kind: 'press', page: page.title, row: at });
	};
	const word = ({ label }: AgentPageAction): string => {
		const words = actionWords(label);
		return words === null ? label : intl.formatMessage(words);
	};
	const stepped = isAt(steppedOn(running), at);
	const listed = options.length > 0;
	const open = listed || choice.details.length > 0;
	const adding = choice.adds ? addingWords(choice.text) : null;
	let text = choiceText(intl, page.title, choice);
	if (choice.more !== null) text = intl.formatMessage(messages.more, { count: choice.more });
	else if (adding !== null) text = intl.formatMessage(adding);
	else if (text === '' && choice.current) text = intl.formatMessage(messages.current);
	let shownValue = value === null ? null : (valueText(intl, value) ?? value);
	if (choice.message !== null) shownValue = messageWords(intl, choice.message);
	else if (state === 'off' || state === 'starting') {
		shownValue = intl.formatMessage(markWords(state));
	}
	// How a server stands comes before its name; what became of a choice, where more could be done.
	const settled = state === 'approved' || state === 'installed' || state === 'rejected';
	const trailing = !described && (shownValue !== null || choice.time !== null);
	const ending = trailing ? '' : undefined;
	const opens =
		!trailing && !offered && !choice.adds && press !== null && opensMore(page, choice, press);
	// What is on its way shows at once.
	const toggling = stepped && running?.kind === 'press' && running.key === toggle?.key;
	const on = toggling ? checked !== true : checked === true;
	const words = (
		<>
			{choice.adds ? (
				<span className={styles['icon']}>
					<ProductIcon name='add' />
				</span>
			) : null}
			{state === null || settled ? null : <ChoiceState ending={false} state={state} />}
			<span className={styles['words']} data-described={described ? '' : undefined}>
				<span
					className={styles['text']}
					data-code={choice.time === null ? undefined : ''}
					data-message={choice.message === null ? undefined : ''}
					dir='auto'
				>
					{text}
				</span>
				{shownValue === null ? null : (
					<span className={styles['value']} data-ending={ending} dir='auto'>
						{shownValue}
					</span>
				)}
				{choice.time === null ? null : (
					<span className={styles['value']} data-ending={ending}>
						{choice.time}
					</span>
				)}
			</span>
			{choice.current && choice.text !== '' ? (
				<span className={styles['icon']}>
					<ProductIcon name='check' />
				</span>
			) : null}
		</>
	);
	const became = settled ? <ChoiceState ending state={state} /> : null;
	// Where pressing the row ticks it, the row is the box to assistive technology, too.
	const ticks = checked !== null && toggle !== null && toggle === press;
	let control: ReactNode = null;
	if (ticks) {
		control = (
			<span className={styles['tick']}>
				<Checkbox aria-hidden checked={on} tabIndex={-1} onCheckedChange={() => take(toggle)} />
			</span>
		);
	} else if (checked !== null && toggle !== null) {
		control = (
			<Switch aria-label={text} checked={on} size='sm' onCheckedChange={() => take(toggle)} />
		);
	}
	return (
		<li className={styles['row']} data-page-marked={choice.marked ? '' : undefined}>
			<div
				className={styles['line']}
				data-ends={trailing || settled ? '' : undefined}
				data-stepped={stepped ? '' : undefined}
			>
				{control}
				{press === null ? (
					<span className={styles['main']}>
						{words}
						{became}
					</span>
				) : (
					<button
						aria-checked={ticks ? on : undefined}
						aria-expanded={open ? true : undefined}
						className={styles['main']}
						data-page-row=''
						role={ticks ? 'checkbox' : undefined}
						type='button'
						onClick={() => {
							if (listed && closesByBack(page, choice)) {
								run({ key: 'back', kind: 'press', page: page.title, row: null });
							} else take(press);
						}}
					>
						{words}
						{open || (opens && !ticks) ? (
							<span className={styles['disclosure']} data-open={open ? '' : undefined}>
								<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
							</span>
						) : null}
						{became}
					</button>
				)}
				{beside.length === 0 ? null : (
					<span className={styles['actions']} data-quiet={beside.every(takesAway) ? '' : undefined}>
						{beside.map((action, index) => {
							const icon = actionIcon(action);
							// Without a press of its own the row is reached by its first button.
							const stop = press === null && index === 0;
							return icon === null ? (
								<Button
									key={action.key}
									className={styles['decision']}
									data-page-stop={stop ? '' : undefined}
									size='xs'
									variant='ghost'
									onClick={() => take(action)}
								>
									{word(action)}
								</Button>
							) : (
								<LineAction
									key={action.key}
									icon={icon}
									label={word(action)}
									stop={stop}
									onClick={() => take(action)}
								/>
							);
						})}
					</span>
				)}
			</div>
			{open ? <div className={styles['opened']}>{children}</div> : null}
		</li>
	);
}
