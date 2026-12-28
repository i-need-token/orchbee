import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationMessages,
	agentConversationNavigationMessages,
	agentConversationPageMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import type { OpenPopups } from '@orchbee/ui/components';
import {
	memo,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	type ReactNode,
	type Ref,
} from 'react';

import type {
	AgentPage,
	AgentPageChoice,
	AgentPageStep,
} from '../../../../../agent-conversation-model';
import {
	agentAway,
	listedPoints,
	listsMessages,
	onlyTells,
	rewindLoss,
} from '../../../../../agent-conversation-policy';
import { conversationShortcutKeys } from '../../../../agent-conversation-shortcuts';
import type {
	AgentConversationViewPorts,
	ConversationActions,
	ConversationAnswerResult,
	ConversationElsewhere,
	ConversationHandedBack,
	ConversationHindrance,
	ConversationSnapshot,
} from '../../../../agent-conversation-view-ports';
import type { ConversationSwitches } from '../../types/conversation-switches';

import { AgentPageCard } from './components/agent-page-card/AgentPageCard';
import { BackgroundList } from './components/background-list/BackgroundList';
import { Composer } from './components/composer/Composer';
import { DockBox } from './components/dock-box/DockBox';
import { EarlierConversations } from './components/earlier-conversations/EarlierConversations';
import { ElsewhereLine } from './components/elsewhere-line/ElsewhereLine';
import { PendingDock } from './components/pending-dock/PendingDock';
import { PlanProgressLine } from './components/plan-progress-line/PlanProgressLine';
import { PreviousConversation } from './components/previous-conversation/PreviousConversation';
import { RecentConversations } from './components/recent-conversations/RecentConversations';
import { ReviewsLine } from './components/reviews-line/ReviewsLine';
import { StatusLine } from './components/status-line/StatusLine';
import type {
	ComposerHandle,
	ComposerHost,
	ComposerWait,
	ConversationDockHandle,
	ConversationDockLinks,
	DockCardHandle,
	DockRequestsHandle,
	DockShortcutAction,
} from './types/dock-parts';
import { agentName } from '../../utils/agentName';
import { startingState } from '../../utils/starting-activity';
import styles from './ConversationDock.module.css';

/** Shared, so that a conversation nothing comes back in changes nothing between snapshots. */
const NOTHING_BACK: readonly ConversationHandedBack[] = [];
/** The Agent's command that shows the files that wait for the person's review. */
const REVIEW_COMMAND = '/artifact';

/**
 * What comes before a message can go; null for nothing. A page of the Agent's that can be closed
 * holds none back: sending leaves it first. Nor does one that only says what the Agent is busy with:
 * what is sent meanwhile waits for the end of that.
 */
function composerWait({
	agentPage,
	agentScreenUnread,
	conversation,
	pending,
	start,
}: ConversationSnapshot): ComposerWait | null {
	if (pending.some(({ blocking, kind }) => kind === 'question' && blocking)) return 'question';
	if (
		(agentPage?.closable === false && !onlyTells(agentPage)) ||
		pending.some(
			({ blocking, kind, origin }) => kind === 'approval' && blocking && origin.kind === 'main',
		)
	) {
		return 'step-above';
	}
	if (agentScreenUnread !== null && agentScreenUnread !== undefined) {
		return agentScreenUnread.kind === 'request' ? 'unread-request' : 'screen';
	}
	return start?.progress === 'starting' && conversation.entries.length === 0 ? 'start' : null;
}

interface ConversationDockProps {
	readonly ref?: Ref<ConversationDockHandle> | undefined;
	readonly snapshot: ConversationSnapshot;
	readonly actions: Partial<ConversationActions>;
	/** Gives the conversation's list the keys, where the input box takes none. */
	readonly focusList: () => void;
	/**
	 * Brings into sight what a request is about, which for a subagent's conversation is in the main
	 * one, whose requests show under it too.
	 */
	readonly revealAsked: (itemId: string) => void;
	/** Brings an item of the conversation into sight. */
	readonly revealItem: (itemId: string) => void;
	/** Goes back from a subagent's conversation to the main one; null for any other. */
	readonly backToMain: (() => void) | null;
	/** What the input box takes from the view around it. */
	readonly host: ComposerHost;
	/** The menus and cards open in the view, whichever part of it they opened from. */
	readonly popups: OpenPopups;
	readonly keepClear: AgentConversationViewPorts['keepClear'];
	/** Where another run of the Agent has the conversation open too; null for none. */
	readonly elsewhere: ConversationElsewhere | null;
	readonly switches: ConversationSwitches;
	/** Whether nothing is in the conversation yet, whose input box stands in the middle of the view. */
	readonly blank: boolean;
	/** Whether the person works with a finger, whose tap alone puts the keys in a text field. */
	readonly touch: boolean;
	/** Takes the input box's place, as where the conversation is only read. */
	readonly input?: ReactNode | undefined;
}

/**
 * What stays below a conversation: one box, which holds the input with the Agent's settings, and in
 * it what the Agent asks of the person or a page of the Agent's. While nothing can be sent before
 * the person dealt with those, they stand in the text's place. Above the box, in lines, are the
 * plan the Agent keeps, the files to review, that the conversation is open in another place too, and
 * its background tasks and queued messages. Under it is the status line the Agent draws, and under
 * the box of a new conversation the last ones before it.
 */
export const ConversationDock = memo(function ConversationDock({
	actions,
	backToMain,
	blank,
	elsewhere,
	focusList,
	host,
	input,
	keepClear,
	popups,
	ref,
	revealAsked,
	revealItem,
	snapshot,
	switches,
	touch,
}: ConversationDockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLDivElement>(null);
	const composer = useRef<ComposerHandle>(null);
	const pending = useRef<DockRequestsHandle>(null);
	const page = useRef<DockCardHandle>(null);
	const focusInput = useMemoizedFn((): boolean => composer.current?.focus() ?? false);
	/** What the person pressed for a page of the Agent's that has yet to open; null for nothing. */
	const askedFrom = useRef<Element | null>(null);
	/**
	 * Whether focus is free to move into a page that opens: in an input box that holds nothing, or
	 * still where the person pressed for the page, which may have left with what it stood in.
	 */
	const pageTakesFocus = useMemoizedFn((): boolean => {
		const from = askedFrom.current;
		askedFrom.current = null;
		if (composer.current?.rests() === true) return true;
		const active = document.activeElement;
		return from !== null && (active === from || active === document.body);
	});
	const focusComposer = useMemoizedFn(() => {
		if (touch || !focusInput()) focusList();
	});
	const noteFailure = useMemoizedFn(
		(said: string, reason: string | null, cause?: ConversationHindrance) =>
			composer.current?.noteFailure(said, reason, cause),
	);
	const takesQuotes = useMemoizedFn((): boolean => composer.current?.takesQuotes() ?? false);
	const addQuote = useMemoizedFn((text: string) => composer.current?.addQuote(text));
	const focusPending = useMemoizedFn(() => pending.current?.focus() ?? false);
	/** Gives the keys the box's text had to what took its place, where no key answers it yet. */
	const rest = useMemoizedFn(() => {
		if (pending.current?.rest() !== true) page.current?.focus();
	});
	const stopTurn = useMemoizedFn(() => {
		composer.current?.stop();
	});
	const appendToDraft = useMemoizedFn((text: string) => composer.current?.appendToDraft(text));
	const links = useMemo(
		(): ConversationDockLinks => ({ appendToDraft, focusComposer, focusPending }),
		[appendToDraft, focusComposer, focusPending],
	);
	const exitKeys = conversationShortcutKeys('interrupt', host.ports.shortcutPlatform);
	const interrupt = useMemoizedFn((): boolean => {
		// What starts with the first message is stopped as by its button, until its Agent has that.
		const stopped = startingState(snapshot) !== null && composer.current?.stop() === true;
		const { typeControlC } = actions;
		if (!stopped && typeControlC === undefined) return false;
		// What is open over the box would cover what the box says next, as that one more ends the Agent.
		popups.closeAll();
		if (stopped || typeControlC === undefined) return true;
		const failed = (reason: string | null): void => {
			const agent = agentName(intl, snapshot.conversation.source);
			const said = agentConversationComposerMessages.exitKeyNotTyped;
			noteFailure(intl.formatMessage(said, { agent, keys: exitKeys }), reason);
		};
		typeControlC()
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null));
		return true;
	});
	const run = useMemoizedFn((action: DockShortcutAction): boolean => {
		switch (action) {
			case 'focus-request':
				return focusPending() || (page.current?.focus() ?? false);
			case 'interrupt':
				return interrupt();
			case 'send-other-way':
				return composer.current?.sendOtherWay() ?? false;
			case 'stop':
				return composer.current?.stop() ?? false;
		}
	});
	useImperativeHandle(ref, () => ({ addQuote, focusInput, noteFailure, run, takesQuotes }), [
		addQuote,
		focusInput,
		noteFailure,
		run,
		takesQuotes,
	]);
	const { activity, start } = snapshot;
	// While the Agent starts with the first message it is busy as in a turn, which stopping ends, and a
	// next message waits for the end of the first turn: it has none to take a message into yet. Nor has
	// it one while it waits for a command the person runs in their own shell.
	const starting = startingState(snapshot);
	const agentState = starting ?? activity?.state ?? null;
	const awaitsCommand = agentState === 'awaiting-command';
	const inTurn = starting === null && !awaitsCommand;
	const capabilities = useMemo(
		() =>
			inTurn
				? snapshot.capabilities
				: {
						...snapshot.capabilities,
						busySendModes: snapshot.capabilities.busySendModes.filter(
							(mode) => mode === 'after-turn',
						),
					},
		[inTurn, snapshot.capabilities],
	);
	const { agentPage = null, agentScreenUnread = null, reviews = 0 } = snapshot;
	const { actOnPage, send, stop = null } = actions;
	const working = agentState === 'working' || agentState === 'waiting';
	// Stopping a start ends no screen the Agent shows, as stopping its turn does.
	const stopsTurn = working && (starting === null || start?.progress === 'taken');
	// What such a screen shows goes on changing, and only its card follows that.
	const screenUnread = agentScreenUnread !== null;
	// The words of a draft that shows only in part cannot come over, so they stay in the way.
	const draftUnread = snapshot.agentDraft?.text === null;
	const hindrances = useMemo((): ReadonlySet<ConversationHindrance> => {
		const standing = new Set<ConversationHindrance>();
		if (draftUnread) standing.add('agent-draft');
		if (agentState === 'ended') standing.add('agent-gone');
		if (screenUnread) standing.add('agent-screen');
		if (working || awaitsCommand) standing.add('turn');
		return standing;
	}, [agentState, awaitsCommand, draftUnread, screenUnread, working]);
	const lossAt = useMemoizedFn((shown: AgentPage, row: AgentPageChoice) =>
		rewindLoss(snapshot.conversation, shown, row),
	);
	const { conversation } = snapshot;
	const points = useMemo(() => listedPoints(conversation, agentPage), [agentPage, conversation]);
	const actOnShown = useMemoizedFn(
		async (step: AgentPageStep): Promise<ConversationAnswerResult> => {
			if (actOnPage === undefined) return { kind: 'failed', reason: null };
			const goesBack =
				agentPage !== null &&
				listsMessages(agentPage) &&
				(step.kind === 'go-back' || (step.kind === 'press' && step.row !== null));
			const result = await actOnPage(step);
			// The Agent closes its list before it goes back, so that nothing there could say it did not.
			if (goesBack && result.kind === 'failed') {
				noteFailure(intl.formatMessage(agentConversationPageMessages.goBackFailed), null);
			}
			return result;
		},
	);
	const openReviews = useMemoizedFn(() => {
		askedFrom.current = document.activeElement;
		const failed = (reason: string | null, cause?: ConversationHindrance): void => {
			noteFailure(intl.formatMessage(agentConversationPageMessages.reviewsFailed), reason, cause);
		};
		send?.({ attachments: [], localId: crypto.randomUUID(), mode: null, text: REVIEW_COMMAND })
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason, result.cause);
			})
			.catch(() => failed(null));
	});
	const { manageConversations, showBackground } = actions;
	const manageEarlier = useMemo(
		() =>
			manageConversations === undefined
				? null
				: () => {
						askedFrom.current = document.activeElement;
						const failed = (reason: string | null, cause?: ConversationHindrance): void => {
							const said = intl.formatMessage(
								agentConversationNavigationMessages.earlierManageFailed,
							);
							noteFailure(said, reason, cause);
						};
						manageConversations()
							.then((result) => {
								if (result.kind === 'failed') failed(result.reason, result.cause);
							})
							.catch(() => failed(null));
					},
		[intl, manageConversations, noteFailure],
	);
	const showOutput = useMemo(
		() =>
			showBackground === undefined
				? null
				: (taskId: string) => {
						askedFrom.current = document.activeElement;
						return showBackground(taskId);
					},
		[showBackground],
	);
	const waitsOn = composerWait(snapshot);
	// Nothing goes to the Agent before these are dealt with, and what is sent from a page of its own
	// closes that first, so they stand in the text's place. A page with nothing to do on it leaves it
	// to the text, for the person to go on writing.
	const held =
		(agentPage !== null && !onlyTells(agentPage)) ||
		screenUnread ||
		waitsOn === 'question' ||
		waitsOn === 'step-above';
	const { source } = conversation;
	const { pending: requests, plan } = snapshot;
	const stopsAsked = stopsTurn && stop !== null;
	// Kept as they are while what they show is, so that the input box draws only for its own changes.
	const cards = useMemo(
		() => (
			<>
				<PendingDock
					ref={pending}
					actions={actions}
					links={links}
					pending={requests}
					revealItem={revealAsked}
					source={source}
					stop={stopsAsked ? stopTurn : null}
				/>
				{actOnPage === undefined ? null : (
					<AgentPageCard
						ref={page}
						act={actOnShown}
						page={agentPage}
						platform={host.ports.shortcutPlatform}
						points={points}
						rewindLoss={lossAt}
						source={source}
						stop={stopsAsked ? stop : null}
						takesFocus={pageTakesFocus}
						touch={touch}
						unread={agentScreenUnread}
						onLeave={focusComposer}
					/>
				)}
			</>
		),
		[
			actOnPage,
			actOnShown,
			actions,
			agentPage,
			agentScreenUnread,
			focusComposer,
			host.ports.shortcutPlatform,
			links,
			lossAt,
			pageTakesFocus,
			points,
			requests,
			revealAsked,
			source,
			stop,
			stopTurn,
			stopsAsked,
			touch,
		],
	);
	const showsReviews = reviews > 0 && send !== undefined && agentPage === null && !screenUnread;
	const lines = useMemo(
		() => (
			<>
				{plan === null || plan.items.length === 0 ? null : <PlanProgressLine plan={plan} />}
				{showsReviews ? <ReviewsLine count={reviews} onOpen={openReviews} /> : null}
				{elsewhere === null || send === undefined ? null : (
					<ElsewhereLine
						agent={agentName(intl, source)}
						copy={switches.copy}
						elsewhere={elsewhere}
					/>
				)}
			</>
		),
		[elsewhere, intl, openReviews, plan, reviews, send, showsReviews, source, switches.copy],
	);
	const { agentStatusLine = null } = snapshot;
	const { statusLineLook } = host;
	const noteCopyFailure = useMemoizedFn(() =>
		noteFailure(intl.formatMessage(agentConversationMessages.copyFailed), null),
	);
	const under = useMemo(
		() =>
			agentStatusLine === null ? null : (
				<StatusLine
					look={statusLineLook}
					rows={agentStatusLine}
					onCopyFailed={noteCopyFailure}
					onHidden={focusComposer}
				/>
			),
		[agentStatusLine, focusComposer, noteCopyFailure, statusLineLook],
	);
	useLayoutEffect(
		() => (root.current === null ? undefined : keepClear?.(root.current)),
		[keepClear],
	);
	const { earlier, listing, picker, previous } = switches;
	let before: ReactNode = null;
	if (listing !== null) {
		before = (
			<RecentConversations
				key={`${source}\n${conversation.workspace ?? ''}`}
				all={earlier}
				list={listing}
				now={host.now}
				platform={host.ports.shortcutPlatform}
			/>
		);
	} else if (previous !== null) before = <PreviousConversation way={previous} />;
	return (
		<div ref={root} className={styles['root']} data-slot='conversation-dock'>
			{input === undefined ? (
				<Composer
					ref={composer}
					actions={actions}
					agentDraft={snapshot.agentDraft}
					agentState={agentState}
					autoAllow={snapshot.autoAllow}
					backToMain={backToMain}
					background={snapshot.background}
					capabilities={capabilities}
					cards={cards}
					controls={snapshot.controls}
					exitKeys={snapshot.exitArmed === true ? exitKeys : null}
					handedBack={snapshot.handedBack ?? NOTHING_BACK}
					held={held}
					hindrances={hindrances}
					host={host}
					lines={lines}
					queue={snapshot.queue}
					revealItem={revealItem}
					showOutput={showOutput}
					source={source}
					start={snapshot.start ?? null}
					stopping={activity?.stopping ?? false}
					subagent={snapshot.conversation.parent !== null}
					switches={switches}
					touch={touch}
					under={under}
					usage={snapshot.usage}
					waitsOn={waitsOn}
					onHeld={rest}
				/>
			) : (
				<>
					<DockBox
						answersOnly
						lines={
							<>
								{lines}
								<BackgroundList
									host={host}
									revealItem={revealItem}
									showOutput={null}
									stopTask={null}
									tasks={snapshot.background}
								/>
							</>
						}
					>
						{cards}
					</DockBox>
					{input}
				</>
			)}
			{!blank || held ? null : before}
			{listing === null ? null : (
				<EarlierConversations
					focusComposer={focusComposer}
					listing={listing}
					manage={agentAway(agentState) ? null : manageEarlier}
					now={host.now}
					picker={picker}
					platform={host.ports.shortcutPlatform}
					touch={touch}
				/>
			)}
		</div>
	);
});
