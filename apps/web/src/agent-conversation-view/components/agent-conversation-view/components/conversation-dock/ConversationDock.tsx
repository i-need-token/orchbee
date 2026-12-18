import { useMemoizedFn } from '@orchbee/foundation/react';
import { memo, useImperativeHandle, useMemo, useRef, type ReactNode, type Ref } from 'react';

import type {
	ConversationActions,
	ConversationHindrance,
	ConversationSnapshot,
} from '../../../../agent-conversation-view-ports';
import {
	IslandCard,
	type ConversationIsland,
	type IslandCardHandle,
} from '../../../../../agent-conversation-island';
import type { ConversationSwitches } from '../../types/conversation-switches';

import { BackgroundList } from './components/background-list/BackgroundList';
import { Composer } from './components/composer/Composer';
import { UnshownCommand } from './components/unshown-command/UnshownCommand';
import { PendingDock } from './components/pending-dock/PendingDock';
import type {
	ComposerHandle,
	ComposerHost,
	ComposerWait,
	ConversationDockHandle,
	ConversationDockLinks,
	DockShortcutAction,
	PendingDockHandle,
} from './types/dock-parts';
import { startingState } from '../../utils/starting-activity';
import styles from './ConversationDock.module.css';

/** What the Agent waits on that the person deals with before a message can go; null for nothing. */
function composerWait(
	snapshot: ConversationSnapshot,
	island: ConversationIsland | null,
): ComposerWait | null {
	if (snapshot.pending.some((request) => request.kind === 'question' && request.blocking)) {
		return 'question';
	}
	// The Agent's screen takes nothing else while it waits on a step of its own, shown above as a card
	// or as itself, or while its list the person opened to pick from is open.
	if (
		island?.kind === 'waiting' ||
		island?.kind === 'picking' ||
		snapshot.pending.some(
			(request) =>
				request.kind === 'approval' && request.blocking && request.origin.kind === 'main',
		)
	) {
		return 'step-above';
	}
	// The Agent's own list of its earlier conversations, and a page of its own in its input box's
	// place, take every key until they close.
	if (snapshot.agentListOpen === true) return 'agent-list';
	if (snapshot.agentPageOpen === true) return 'agent-page';
	// Waiting with nothing to show here, the Agent waits on what the view cannot show.
	if (snapshot.activity?.state === 'waiting' && snapshot.pending.length === 0) return 'unshown';
	return null;
}

interface ConversationDockProps {
	readonly ref?: Ref<ConversationDockHandle> | undefined;
	readonly snapshot: ConversationSnapshot;
	readonly actions: Partial<ConversationActions>;
	/** Brings an item of the conversation into sight. */
	readonly revealItem: (itemId: string) => void;
	/** What the input box takes from the view around it. */
	readonly host: ComposerHost;
	readonly switches: ConversationSwitches;
	/** What the Agent draws itself, shown above what it asks of the person; null for none. */
	readonly island?: ConversationIsland | null | undefined;
	/** Takes the input box's place, as where the conversation is only read. */
	readonly input?: ReactNode | undefined;
}

/**
 * What stays below a conversation: what the Agent draws itself where the view has no card for it and
 * what the Agent asks of the person on top, the plan it keeps, then its background tasks and queued
 * messages, and the input box with the Agent's settings.
 */
export const ConversationDock = memo(function ConversationDock({
	actions,
	host,
	input,
	island = null,
	ref,
	revealItem,
	snapshot,
	switches,
}: ConversationDockProps): ReactNode {
	const composer = useRef<ComposerHandle>(null);
	const pending = useRef<PendingDockHandle>(null);
	const islandCard = useRef<IslandCardHandle>(null);
	const focusInput = useMemoizedFn((): boolean => composer.current?.focus() ?? false);
	const focusComposer = useMemoizedFn(() => {
		focusInput();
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
				return focusPending() || (islandCard.current?.focus() ?? false);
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
	const { activity, start, unshownCommand } = snapshot;
	// While the Agent starts with the first message it is busy as in a turn, and a next message waits
	// for the end of the first turn: it has no turn to take a message into or to stop yet.
	const starting = startingState(start);
	const capabilities = useMemo(
		() =>
			starting === null
				? snapshot.capabilities
				: {
						...snapshot.capabilities,
						busySendModes: snapshot.capabilities.busySendModes.filter(
							(mode) => mode === 'after-turn',
						),
					},
		[snapshot.capabilities, starting],
	);
	const agentState = starting ?? activity?.state ?? null;
	const { agentDraft, agentListOpen, agentPageOpen, agentScreenUnread } = snapshot;
	const queued = snapshot.queue.length > 0;
	const hindrances = useMemo((): ReadonlySet<ConversationHindrance> => {
		const standing = new Set<ConversationHindrance>();
		if (agentDraft === true) standing.add('agent-draft');
		if (agentState === 'ended') standing.add('agent-gone');
		if (agentListOpen === true) standing.add('agent-list');
		if (agentPageOpen === true) standing.add('agent-page');
		if (agentScreenUnread === true) standing.add('agent-screen');
		if (queued) standing.add('queue');
		if (agentState === 'working' || agentState === 'waiting') standing.add('turn');
		return standing;
	}, [agentDraft, agentListOpen, agentPageOpen, agentScreenUnread, agentState, queued]);
	// A conversation whose Agent has not started has its input box in the middle of the view.
	const draft = start?.progress === null && snapshot.conversation.entries.length === 0;
	return (
		<div className={styles['root']} data-draft={draft ? '' : undefined}>
			{island === null ? null : (
				<IslandCard ref={islandCard} island={island}>
					{unshownCommand === null || island.screen === null || island.kind === 'picking' ? null : (
						<UnshownCommand command={unshownCommand.command} subagent={unshownCommand.subagent} />
					)}
				</IslandCard>
			)}
			<PendingDock
				ref={pending}
				actions={actions}
				links={links}
				pending={snapshot.pending}
				plan={snapshot.plan}
				revealItem={revealItem}
				source={snapshot.conversation.source}
			/>
			{input === undefined || snapshot.background.length === 0 ? null : (
				<div className={styles['background']}>
					<BackgroundList
						host={host}
						revealItem={revealItem}
						stopTask={null}
						tasks={snapshot.background}
					/>
				</div>
			)}
			{input ?? (
				<Composer
					ref={composer}
					actions={actions}
					agentState={agentState}
					autoAllow={snapshot.autoAllow}
					background={snapshot.background}
					capabilities={capabilities}
					controls={snapshot.controls}
					hindrances={hindrances}
					host={host}
					queue={snapshot.queue}
					revealItem={revealItem}
					source={snapshot.conversation.source}
					start={snapshot.start ?? null}
					stopping={activity?.stopping ?? false}
					subagent={snapshot.conversation.parent !== null}
					switches={switches}
					usage={snapshot.usage}
					waitsOn={composerWait(snapshot, island)}
				/>
			)}
		</div>
	);
});
