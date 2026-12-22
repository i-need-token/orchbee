import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';

import type {
	AgentPage,
	AgentPageAction,
	AgentPageStep,
} from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import type { ConversationActions } from '../../../../../../../../agent-conversation-view-ports';
import { leavesCard } from '../../../../utils/card-keys';
import { usePageField } from '../../hooks/usePageField';
import { usePageScroll } from '../../hooks/usePageScroll';
import { usePageSteps, type PageTrouble } from '../../hooks/usePageSteps';
import { usePageTrail } from '../../hooks/usePageTrail';
import { pageActions } from '../../utils/page-actions';
import { matchingEntries } from '../../utils/matchingEntries';
import { asksToLeave, pageLayout } from '../../utils/page-layout';
import { actionWords, fieldWords, noteWords, tabWords, titleWords } from '../../utils/page-words';
import { PageEntries } from '../page-entries/PageEntries';
import { PageField } from '../page-field/PageField';
import styles from './OpenPage.module.css';

interface OpenPageProps {
	readonly page: AgentPage;
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly act: ConversationActions['actOnPage'];
	readonly openLink: (href: string) => void;
	/** Hands the keys back to the input box. */
	readonly onLeave: () => void;
}

const messages = agentConversationPageMessages;
/** A list this long can be narrowed by typing. */
const LONG_LIST = 9;

/** Moves focus to the row before or after the one it is on, or from the box to the first one. */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	if (event.nativeEvent.isComposing || !(event.target instanceof Element)) return;
	const { target } = event;
	const stops = [
		...event.currentTarget.querySelectorAll<HTMLElement>(
			'[data-page-field]:not(:disabled), [data-page-row]',
		),
	];
	// From another control of a row, the way goes on from that row.
	const from = target.closest('li')?.querySelector('[data-page-row]') ?? target;
	const at = stops.findIndex((stop) => stop === from);
	const next = stops[event.key === 'ArrowDown' ? at + 1 : at - 1];
	if (next === undefined || (at === -1 && event.key === 'ArrowUp')) return;
	event.preventDefault();
	next.focus();
}

/** What came of the last step on a page that is not simply done. */
function PageStatus({
	slow,
	trouble,
}: {
	readonly slow: boolean;
	readonly trouble: PageTrouble | null;
}): ReactNode {
	const intl = useOrchbeeIntl();
	if (slow) return intl.formatMessage(messages.working);
	if (trouble === null) return null;
	if (trouble.kind === 'unconfirmed') return intl.formatMessage(messages.unconfirmed);
	const { reason } = trouble;
	return (
		<span className={styles['failed']}>
			{reason === null
				? intl.formatMessage(messages.failedPlain)
				: intl.formatMessage(messages.failed, { reason })}
		</span>
	);
}

/**
 * A page of the Agent's in a card, in place of the screen the Agent draws it on: its title with the
 * way back to the page that opened it and out of it, its views, its box, what it holds, and what it
 * takes as a whole. Each press goes to the Agent, one after another, and the card shows the page as
 * the Agent shows it then.
 */
export function OpenPage({ act, agent, onLeave, openLink, page }: OpenPageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { run, running, slow, trouble } = usePageSteps(act, page.title);
	const trail = usePageTrail(page);
	const typed = usePageField(page, run);
	const { body, turn } = usePageScroll(page);
	const [filter, setFilter] = useState({ text: '', title: page.title });
	const layout = useMemo(() => pageLayout(page), [page]);
	const { closable, field, note, tabs, window: shown } = page;
	const shownTitle = trail.at(-1)?.title ?? page.title;
	const titled = titleWords(shownTitle);
	const title =
		titled === null
			? withoutDirectionControls(shownTitle === '' ? agent : shownTitle)
			: intl.formatMessage(titled, { agent });
	const actions = pageActions(page);
	const goesBack = trail.length > 1;
	const word = ({ label }: AgentPageAction): string => {
		const words = actionWords(label);
		return words === null ? label : intl.formatMessage(words);
	};
	const press = (key: string): AgentPageStep => ({
		key,
		kind: 'press',
		page: page.title,
		row: null,
	});
	/** Takes what the box of a form holds along; a search goes by itself. */
	const take = (step: AgentPageStep): void => {
		run(...(field?.search === false ? typed.unsent() : []), step);
	};
	const goBack = (): void => run(press('back'));
	const close = (): void => run({ kind: 'close' });
	const keyDown = (event: KeyboardEvent<HTMLElement>): void => {
		if (!leavesCard(event.nativeEvent)) {
			moveFocus(event);
			return;
		}
		event.preventDefault();
		if (goesBack) goBack();
		else if (closable) close();
		else onLeave();
	};

	// A page that searches only by keys of its own is narrowed here, where all of it shows.
	const narrows =
		field?.search === true &&
		!field.fillable &&
		field.text === '' &&
		shown === null &&
		layout.entries.filter(({ kind }) => kind === 'choice').length >= LONG_LIST;
	const narrowed = filter.title === page.title ? filter.text : '';
	const entries = narrows ? matchingEntries(layout.entries, narrowed) : layout.entries;
	let box: ReactNode = null;
	if (field !== null && (field.search ? field.fillable || field.text !== '' || narrows : true)) {
		const { complete, enter } = actions;
		const hint = field.hint === null ? null : fieldWords(field.hint);
		const label = hint === null ? field.hint : intl.formatMessage(hint);
		let change: ((text: string) => void) | null = null;
		if (narrows) change = (text) => setFilter({ text, title: page.title });
		else if (field.fillable) change = typed.change;
		box = (
			<PageField
				label={field.search ? null : (label ?? intl.formatMessage(messages.field))}
				placeholder={
					field.search ? intl.formatMessage(narrows ? messages.filter : messages.search) : null
				}
				text={narrows ? narrowed : typed.text}
				onChange={change}
				onEnter={() => {
					if (field.search) typed.search();
					else if (enter !== null) take(press(enter.key));
					else run(...typed.unsent());
				}}
			>
				{complete === null ? null : (
					<Button size='sm' variant='secondary' onClick={() => take(press(complete.key))}>
						{word(complete)}
					</Button>
				)}
			</PageField>
		);
	}

	let content: ReactNode;
	let buttons = actions.buttons;
	if (asksToLeave(page)) {
		// Its own answers: one goes on with the page, and what leaves it is the way back.
		content = <p className={styles['ask']}>{intl.formatMessage(messages.askCancelProject)}</p>;
		box = null;
	} else if (page.rows.length === 0 && field === null && tabs.length === 0) {
		content = <p className={styles['said']}>{intl.formatMessage(messages.subagentBody)}</p>;
	} else if (narrows && narrowed !== '' && entries.length === 0) {
		content = <p className={styles['said']}>{intl.formatMessage(messages.noMatch)}</p>;
	} else {
		content = (
			<PageEntries
				described={layout.described}
				entries={entries}
				openLink={openLink}
				page={page}
				run={run}
				running={running}
			/>
		);
	}
	const asks = asksToLeave(page);
	if (asks) buttons = buttons.filter(({ label }) => actionWords(label) === messages.keepEditing);
	const said = note === null || asks ? null : noteWords(note);
	const turnTo = (key: string): void => {
		turn();
		run(press(key));
	};
	const pages =
		shown === null ||
		page.rows.length === 0 ||
		(shown.first <= 1 && shown.last >= shown.total) ? null : (
			<span className={styles['pages']}>
				<span className={styles['count']}>{intl.formatMessage(messages.rows, shown)}</span>
				<Button
					disabled={shown.first <= 1}
					size='xs'
					variant='ghost'
					onClick={() => turnTo('pgup')}
				>
					{intl.formatMessage(messages.previousRows)}
				</Button>
				<Button
					disabled={shown.last >= shown.total}
					size='xs'
					variant='ghost'
					onClick={() => turnTo('pgdown')}
				>
					{intl.formatMessage(messages.nextRows)}
				</Button>
			</span>
		);
	const status = slow || trouble !== null ? <PageStatus slow={slow} trouble={trouble} /> : null;
	return (
		<section
			aria-label={intl.formatMessage(messages.label, { agent, title })}
			className={styles['card']}
			onKeyDown={keyDown}
		>
			<div className={styles['head']}>
				<div className={styles['line']}>
					{goesBack && !asks ? (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										aria-label={intl.formatMessage(messages.back)}
										size='icon-xs'
										variant='ghost'
									/>
								}
								onClick={goBack}
							>
								<ProductIcon name='arrow-left' />
							</TooltipTrigger>
							<TooltipContent>{intl.formatMessage(messages.back)}</TooltipContent>
						</Tooltip>
					) : null}
					<h3 className={styles['title']} dir='auto'>
						{title}
					</h3>
					{note === null || asks ? null : (
						<span className={styles['note']} dir='auto'>
							{said === null ? note : intl.formatMessage(said)}
						</span>
					)}
					{closable ? (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										aria-label={intl.formatMessage(messages.close)}
										className={styles['close']}
										size='icon-xs'
										variant='ghost'
									/>
								}
								onClick={close}
							>
								<ProductIcon name='close' />
							</TooltipTrigger>
							<TooltipContent>{intl.formatMessage(messages.close)}</TooltipContent>
						</Tooltip>
					) : null}
				</div>
				{tabs.length === 0 || asks ? null : (
					<div className={styles['tabs']}>
						{tabs.map(({ current, label }) => {
							const { count, name, words } = tabWords(label);
							const on = running?.kind === 'tab' ? running.tab === label : current;
							return (
								<button
									key={name}
									aria-pressed={on}
									className={styles['tab']}
									type='button'
									onClick={() => {
										if (!current) take({ kind: 'tab', page: page.title, tab: label });
									}}
								>
									{words === null ? name : intl.formatMessage(words)}
									{count === null ? null : <span className={styles['count']}>{count}</span>}
								</button>
							);
						})}
					</div>
				)}
				{box}
			</div>
			<div ref={body} className={styles['body']} data-page-body=''>
				{content}
			</div>
			{status === null && pages === null && buttons.length === 0 && !asks ? null : (
				<div className={styles['foot']}>
					<div aria-live='polite' className={styles['status']}>
						{status}
					</div>
					{pages}
					{buttons.map((action) => (
						<Button
							key={action.key}
							size='sm'
							variant={action === actions.main ? 'default' : 'secondary'}
							onClick={() => take(press(action.key))}
						>
							{word(action)}
						</Button>
					))}
					{asks ? (
						<Button size='sm' variant='destructive' onClick={goBack}>
							{intl.formatMessage(messages.discard)}
						</Button>
					) : null}
				</div>
			)}
		</section>
	);
}
