import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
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
	AgentPageChoice,
	AgentPageStep,
} from '../../../../../../../../../agent-conversation-model';
import type { RewindPoint } from '../../../../../../../../../agent-conversation-policy';
import type { ConversationActions } from '../../../../../../../../agent-conversation-view-ports';
import { TEXT_FIELD } from '../../../../../../utils/text-field';
import { typesText } from '../../../../../../utils/typesText';
import { leavesCard } from '../../../../utils/card-keys';
import { useBoxFocus } from '../../hooks/useBoxFocus';
import { usePageField } from '../../hooks/usePageField';
import { usePageForm } from '../../hooks/usePageForm';
import { usePageRewind, type RewindLossOf } from '../../hooks/usePageRewind';
import { usePageScroll } from '../../hooks/usePageScroll';
import { usePageSteps, type PageTrouble } from '../../hooks/usePageSteps';
import { usePageTrail } from '../../hooks/usePageTrail';
import { askedChoice, isAt, pageActions, pageButtons } from '../../utils/page-actions';
import { matchingEntries } from '../../utils/matchingEntries';
import { pageLayout } from '../../utils/pageLayout';
import { askedName } from '../../utils/page-asks';
import {
	actionWords,
	busyText,
	choiceText,
	fieldWords,
	saysBusy,
	tabWords,
	titleText,
} from '../../utils/page-words';
import { pageNotes } from '../../utils/pageNotes';
import { PageAsk } from '../page-ask/PageAsk';
import { PageEntries } from '../page-entries/PageEntries';
import { PageField } from '../page-field/PageField';
import { PageForm } from '../page-form/PageForm';
import { PageRewind } from '../page-rewind/PageRewind';
import styles from './OpenPage.module.css';

interface OpenPageProps {
	readonly page: AgentPage;
	/** What the choices of the page that lists the person's messages stand for, in order. */
	readonly points: readonly (RewindPoint | null)[];
	/** The Agent's name, as the product writes it. */
	readonly agent: string;
	readonly act: ConversationActions['actOnPage'];
	readonly rewindLoss: RewindLossOf;
	readonly openLink: (href: string) => void;
	/** Whose keys the person types with. */
	readonly platform: KeyboardShortcutPlatform;
	/** Hands the keys back to the input box. */
	readonly onLeave: () => void;
}

const messages = agentConversationPageMessages;
/** A list this long can be narrowed by typing. */
const LONG_LIST = 9;

/**
 * Moves focus to the row before or after the one it is on, from the box to the first one, or from
 * what holds them all to the first or the last.
 */
function moveFocus(event: KeyboardEvent<HTMLElement>): void {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	if (event.nativeEvent.isComposing || !(event.target instanceof Element)) return;
	const { target } = event;
	const stops = [
		...event.currentTarget.querySelectorAll<HTMLElement>(
			'[data-page-field]:not(:disabled), [data-page-row], [data-page-stop]',
		),
	];
	// From another control of a row, the way goes on from that row.
	const from = target.closest('li')?.querySelector('[data-page-row], [data-page-stop]') ?? target;
	const at = stops.findIndex((stop) => stop === from);
	const up = event.key === 'ArrowUp';
	const next = up && at === -1 && target.matches('[data-page-body]') ? stops.at(-1) : null;
	const other = next ?? (up ? stops[at - 1] : stops[at + 1]);
	if (other === undefined) return;
	event.preventDefault();
	other.focus();
}

/** What came of the last step on a page that is not simply done. */
function PageStatus({
	busy,
	slow,
	trouble,
}: {
	/** What the Agent says it is busy with; null for nothing. */
	readonly busy: string | null;
	readonly slow: boolean;
	readonly trouble: PageTrouble | null;
}): ReactNode {
	const intl = useOrchbeeIntl();
	if (busy !== null) return busy;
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
export function OpenPage({
	act,
	agent,
	onLeave,
	openLink,
	page,
	platform,
	points,
	rewindLoss,
}: OpenPageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { run, running, slow, stepped, trouble } = usePageSteps(act, page.title);
	const trail = usePageTrail(page, stepped);
	const shownTitle = trail.at(-1)?.title ?? page.title;
	// The page with its title, also where the Agent shows it scrolled past that.
	const titled = useMemo(() => ({ ...page, title: shownTitle }), [page, shownTitle]);
	const typed = usePageField(page, run);
	const form = usePageForm(page, shownTitle);
	const { body, turn } = usePageScroll(titled);
	const rewind = usePageRewind(page, body, rewindLoss, run);
	const [filter, setFilter] = useState({ text: '', title: page.title });
	const layout = useMemo(() => pageLayout(titled, points), [points, titled]);
	const { ask, closable, field, tabs, window: shown } = page;
	const asks = ask !== null || rewind.asked !== null;
	const notes = pageNotes(intl, page);
	// It is about the text the Agent has, and makes way for what comes of the next step.
	const fieldNote = running === null && typed.unsent().length === 0 ? notes.field : null;
	const card = useBoxFocus(
		fieldNote?.failed === true ? 'fault' : form.name,
		running === null ? form.asked : -1,
	);
	// The page of one subagent, whose work the conversation shows.
	const subagent =
		layout.entries.length === 0 && field === null && tabs.length === 0 && page.form.length === 0;
	const title = titleText(intl, shownTitle, agent, subagent);
	const actions = pageActions(page);
	const buttons = asks ? [] : pageButtons(page);
	// A form stands until the Agent is done with what the person filled in.
	const working = page.form.length === 0 ? undefined : page.rows.find(({ text }) => saysBusy(text));
	const busy = working === undefined ? null : busyText(intl, working.text);
	// A page with buttons of its own has its way back among them, if any.
	const goesBack = trail.length > 1 && buttons.length === 0;
	const word = ({ label }: Pick<AgentPageAction, 'label'>): string => {
		const words = actionWords(label);
		return words === null ? label : intl.formatMessage(words);
	};
	const press = (key: string, row: AgentPageChoice | null = null): AgentPageStep => ({
		key,
		kind: 'press',
		page: page.title,
		row,
	});
	/** Takes what the boxes of a form hold along; a search goes by itself. */
	const take = (step: AgentPageStep): void => {
		if (busy !== null) return;
		const filled = form.fill();
		if (filled !== null) {
			run(...(field?.search === false ? typed.unsent() : []), ...filled, step);
			return;
		}
		const boxes = body.current?.querySelectorAll<HTMLElement>('[data-page-field]');
		boxes?.[form.fields.findIndex(({ lacks }) => lacks)]?.focus();
	};
	const firstRow = (): HTMLElement | null =>
		body.current?.querySelector<HTMLElement>('[data-page-row]') ?? null;
	const goBack = (): void => run(press('back'));
	const answer = (key: string): void => run(press(key, askedChoice(page)));
	const close = (): void => run({ kind: 'close' });
	/** What the person types on a row goes on into the box that searches the page, as in any such list. */
	const searchOn = ({ currentTarget, nativeEvent, target }: KeyboardEvent<HTMLElement>): void => {
		if (field?.search !== true || !typesText(nativeEvent, platform)) return;
		if (!(target instanceof Element) || target.closest(TEXT_FIELD) !== null) return;
		currentTarget.querySelector<HTMLElement>('[data-page-field]:not(:disabled)')?.focus();
	};
	const keyDown = (event: KeyboardEvent<HTMLElement>): void => {
		if (!leavesCard(event.nativeEvent)) {
			moveFocus(event);
			searchOn(event);
			return;
		}
		event.preventDefault();
		if (ask !== null) answer(ask.no);
		else if (rewind.asked !== null) rewind.answer(null);
		else if (goesBack) goBack();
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
	// What a page on the web gives goes in below the link to that page.
	const gives = field?.search === false && layout.entries.some(({ kind }) => kind === 'links');
	let box: ReactNode = null;
	if (
		field !== null &&
		!asks &&
		(field.search ? field.fillable || field.text !== '' || narrows : true)
	) {
		const { complete, enter } = actions;
		const words = field.hint === null ? null : fieldWords(field.hint);
		const label = words === null ? field.hint : intl.formatMessage(words.label);
		let placeholder: string | null = null;
		if (field.search) placeholder = intl.formatMessage(narrows ? messages.filter : messages.search);
		else if (words !== null && words.placeholder !== null) {
			placeholder = intl.formatMessage(words.placeholder);
		}
		let change: ((text: string) => void) | null = null;
		if (narrows) change = (text) => setFilter({ text, title: page.title });
		else if (field.fillable) change = typed.change;
		box = (
			<PageField
				about={null}
				label={field.search ? null : (label ?? intl.formatMessage(messages.field))}
				note={fieldNote}
				placeholder={placeholder}
				required={false}
				text={narrows ? narrowed : typed.text}
				onChange={change}
				onEnter={() => {
					// Enter takes the first of what the text leaves, as in any list that narrows.
					if (narrows && narrowed !== '') firstRow()?.click();
					else if (field.search) typed.search();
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
	if (ask !== null) {
		content = (
			<PageAsk ask={ask} busy={running !== null} name={askedName(ask, page)} onAnswer={answer} />
		);
	} else if (rewind.asked !== null) {
		const { loss, row } = rewind.asked;
		const asked = layout.entries.find(
			(entry) => entry.kind === 'choice' && isAt(entry.choice.at, row),
		);
		const message =
			asked?.kind === 'choice' ? choiceText(intl, page.title, asked.choice) : row.text;
		content = (
			<PageRewind
				agent={agent}
				busy={running !== null}
				loss={loss}
				message={message}
				onAnswer={rewind.answer}
			/>
		);
	} else if (subagent) {
		content = <p className={styles['said']}>{intl.formatMessage(messages.subagentBody)}</p>;
	} else if (narrows && narrowed !== '' && entries.length === 0) {
		content = <p className={styles['said']}>{intl.formatMessage(messages.noMatch)}</p>;
	} else {
		const { main } = actions;
		content = (
			<>
				<PageEntries
					described={layout.described}
					entries={entries}
					openLink={openLink}
					page={page}
					run={rewind.take}
					running={running}
				/>
				{form.fields.length === 0 ? null : (
					<PageForm
						key={form.name}
						fields={form.fields}
						tried={form.tried && running === null}
						onEnter={() => {
							if (main !== null) take(press(main.key));
						}}
					/>
				)}
			</>
		);
	}
	const turnTo = (key: string): void => {
		turn();
		run(press(key));
	};
	const pages =
		asks ||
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
	const status =
		busy !== null || slow || trouble !== null ? (
			<PageStatus busy={busy} slow={slow} trouble={trouble} />
		) : null;
	return (
		<section
			ref={card}
			aria-label={intl.formatMessage(messages.label, { agent, title })}
			className={styles['card']}
			data-card=''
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
					<div className={styles['said']}>
						<h3 className={styles['title']} dir='auto'>
							{title}
						</h3>
						{notes.title === null || asks ? null : (
							<span
								className={styles['note']}
								data-failed={notes.title.failed ? '' : undefined}
								dir='auto'
							>
								{notes.title.text}
							</span>
						)}
					</div>
					{closable && !asks ? (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										aria-label={intl.formatMessage(messages.close)}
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
							const { count, name, words } = tabWords(label, agent);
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
				{gives ? null : box}
			</div>
			<div
				ref={body}
				className={styles['body']}
				data-page-body=''
				data-page-reads={buttons.length === 0 ? undefined : ''}
				tabIndex={-1}
			>
				{content}
			</div>
			{gives && box !== null ? <div className={styles['after']}>{box}</div> : null}
			{status === null &&
			pages === null &&
			actions.buttons.length === 0 &&
			buttons.length === 0 ? null : (
				<div className={styles['foot']}>
					<div aria-live='polite' className={styles['status']}>
						{status}
					</div>
					{pages}
					{actions.buttons.map((action) => (
						<Button
							key={action.key}
							size='sm'
							variant={action === actions.main ? 'default' : 'secondary'}
							onClick={() => take(press(action.key))}
						>
							{word(action)}
						</Button>
					))}
					{buttons.map((at, index) => {
						const goesOn = actions.main === null && index === buttons.length - 1;
						return (
							<Button
								key={`${at.text}\n${String(at.above)}`}
								size='sm'
								variant={goesOn ? 'default' : 'secondary'}
								onClick={() => run(press('enter', at))}
							>
								{word({ label: at.text })}
							</Button>
						);
					})}
				</div>
			)}
		</section>
	);
}
