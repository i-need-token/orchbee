import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationNavigationMessages,
	agentConversationPageMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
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
import { listedPoints, listsMessages, rewindLoss } from '../../../../../agent-conversation-policy';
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
import { ElsewhereLine } from './components/elsewhere-line/ElsewhereLine';
import { LastShown } from './components/last-shown/LastShown';
import { PendingDock } from './components/pending-dock/PendingDock';
import { ReviewsLine } from './components/reviews-line/ReviewsLine';
import type {
	ComposerHandle,
	ComposerHost,
	ComposerWait,
	ConversationDockHandle,
	ConversationDockLinks,
	DockCardHandle,
	DockShortcutAction,
} from './types/dock-parts';
import { agentName } from '../../utils/agentName';
import { onlyTells } from '../../utils/onlyTells';
import { startingState } from '../../utils/starting-activity';
import styles from './ConversationDock.module.css';

/** Shared, so that a conversation nothing comes back in changes nothing between snapshots. */
const NOTHING_BACK: readonly ConversationHandedBack[] = [];
/** The Agent's command that shows the files that wait for the person's review. */
const REVIEW_COMMAND = '/artifact';

/**
 * What comes before a message can go; null for nothing. A page of the Agent's that can be closed
 * holds none back: sending leaves it first.
 */
function composerWait({
	agentPage,
	agentScreenUnread,
	conversation,
	pending,
	start,
}: ConversationSnapshot): ComposerWait | null {
	if (pending.some(({ blocking, kind }) => kind === 'question' && blocking)) return 'question';
	if (agentPage !== null && agentPage !== undefined && onlyTells(agentPage)) return 'agent-step';
	if (
		agentPage?.closable === false ||
		pending.some(
			({ blocking, kind, origin }) => kind === 'approval' && blocking && origin.kind === 'main',
		)
	) {
		return 'step-above';
	}
	if (agentScreenUnread === 'request') return 'unread-request';
	if (agentScreenUnread === 'screen') return 'screen';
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
	/** What the input box takes from the view around it. */
	readonly host: ComposerHost;
	readonly keepClear: AgentConversationViewPorts['keepClear'];
	/** Where another run of the Agent has the conversation open too; null for none. */
	readonly elsewhere: ConversationElsewhere | null;
	readonly switches: ConversationSwitches;
	/** Whether the person works with a finger, whose tap alone puts the keys in a text field. */
	readonly touch: boolean;
	/** Takes the input box's place, as where the conversation is only read. */
	readonly input?: ReactNode | undefined;
}

/**
 * What stays below a conversation: what the Agent asks of the person on top, the plan it keeps, then
 * a page of the Agent's the person works in, the files to review, that the conversation is open in
 * another place too, its background tasks and queued messages, and the input box with the Agent's
 * settings.
 */
export const ConversationDock = memo(function ConversationDock({
	actions,
	elsewhere,
	focusList,
	host,
	input,
	keepClear,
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
	const pending = useRef<DockCardHandle>(null);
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
	const focusPending = useMemoizedFn(() => pending.current?.focus() ?? false);
	const appendToDraft = useMemoizedFn((text: string) => composer.current?.appendToDraft(text));
	const links = useMemo(
		(): ConversationDockLinks => ({ appendToDraft, focusComposer, focusPending }),
		[appendToDraft, focusComposer, focusPending],
	);
	const run = useMemoizedFn((action: DockShortcutAction): boolean => {
		switch (action) {
			case 'focus-request':
				return focusPending() || (page.current?.focus() ?? false);
			case 'send-other-way':
				return composer.current?.sendOtherWay() ?? false;
			case 'stop':
				return composer.current?.stop() ?? false;
		}
	});
	useImperativeHandle(ref, () => ({ focusInput, noteFailure, run }), [
		focusInput,
		noteFailure,
		run,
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
	// The words of a draft that shows only in part cannot come over, so they stay in the way.
	const draftUnread = snapshot.agentDraft?.text === null;
	const hindrances = useMemo((): ReadonlySet<ConversationHindrance> => {
		const standing = new Set<ConversationHindrance>();
		if (draftUnread) standing.add('agent-draft');
		if (agentState === 'ended') standing.add('agent-gone');
		if (agentScreenUnread !== null) standing.add('agent-screen');
		if (working || awaitsCommand) standing.add('turn');
		return standing;
	}, [agentScreenUnread, agentState, awaitsCommand, draftUnread, working]);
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
	// A conversation whose Agent has not started has its input box in the middle of the view.
	const draft = start?.progress === null && snapshot.conversation.entries.length === 0;
	useLayoutEffect(
		() => (root.current === null ? undefined : keepClear?.(root.current)),
		[keepClear],
	);
	return (
		<div ref={root} className={styles['root']} data-draft={draft ? '' : undefined}>
			<PendingDock
				ref={pending}
				actions={actions}
				links={links}
				pending={snapshot.pending}
				plan={snapshot.plan}
				revealItem={revealAsked}
				source={snapshot.conversation.source}
			/>
			{actOnPage === undefined ? null : (
				<AgentPageCard
					ref={page}
					act={actOnShown}
					page={agentPage}
					platform={host.ports.shortcutPlatform}
					points={points}
					rewindLoss={lossAt}
					source={snapshot.conversation.source}
					stop={stopsTurn ? stop : null}
					takesFocus={pageTakesFocus}
					touch={touch}
					unread={agentScreenUnread}
					onLeave={focusComposer}
				/>
			)}
			{reviews === 0 || send === undefined || agentPage !== null || agentScreenUnread ? null : (
				<ReviewsLine count={reviews} onOpen={openReviews} />
			)}
			{elsewhere === null || send === undefined ? null : (
				<ElsewhereLine
					agent={agentName(intl, snapshot.conversation.source)}
					copy={switches.copy}
					elsewhere={elsewhere}
				/>
			)}
			{start?.lastShown ? (
				<LastShown
					agent={agentName(intl, start.agent)}
					shown={start.lastShown}
					showTerminal={host.ports.showTerminal}
					starting={start.progress !== null}
				/>
			) : null}
			{input === undefined || snapshot.background.length === 0 ? null : (
				<div className={styles['background']}>
					<BackgroundList
						host={host}
						revealItem={revealItem}
						showOutput={null}
						stopTask={null}
						tasks={snapshot.background}
					/>
				</div>
			)}
			{input ?? (
				<Composer
					ref={composer}
					actions={actions}
					agentDraft={snapshot.agentDraft}
					agentState={agentState}
					autoAllow={snapshot.autoAllow}
					background={snapshot.background}
					capabilities={capabilities}
					controls={snapshot.controls}
					handedBack={snapshot.handedBack ?? NOTHING_BACK}
					hindrances={hindrances}
					host={host}
					manageEarlier={manageEarlier}
					queue={snapshot.queue}
					revealItem={revealItem}
					showOutput={showOutput}
					source={snapshot.conversation.source}
					start={snapshot.start ?? null}
					stopping={activity?.stopping ?? false}
					subagent={snapshot.conversation.parent !== null}
					switches={switches}
					touch={touch}
					usage={snapshot.usage}
					waitsOn={composerWait(snapshot)}
				/>
			)}
		</div>
	);
});
