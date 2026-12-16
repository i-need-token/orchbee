import { useMemoizedFn } from '@orchbee/foundation/react';
import { useMemo, useRef, type ReactNode } from 'react';

import type {
	ConversationActions,
	ConversationSnapshot,
} from '../../../../agent-conversation-view-ports';
import { Composer } from './components/composer/Composer';
import { PendingDock } from './components/pending-dock/PendingDock';
import type { ComposerHandle, ConversationDockLinks, PendingDockHandle } from './types/dock-parts';
import styles from './ConversationDock.module.css';

interface ConversationDockProps {
	readonly snapshot: ConversationSnapshot;
	readonly actions: Partial<ConversationActions>;
	/** Brings an item of the conversation into sight. */
	readonly revealItem: (itemId: string) => void;
}

/**
 * What stays below a conversation: what the Agent asks of the person on top, the plan it keeps, then
 * its background tasks and queued messages, and the input box with the Agent's settings.
 */
export function ConversationDock({
	actions,
	revealItem,
	snapshot,
}: ConversationDockProps): ReactNode {
	const composer = useRef<ComposerHandle>(null);
	const pending = useRef<PendingDockHandle>(null);
	const focusComposer = useMemoizedFn(() => composer.current?.focus());
	const focusPending = useMemoizedFn(() => pending.current?.focus() ?? false);
	const appendToDraft = useMemoizedFn((text: string) => composer.current?.appendToDraft(text));
	const links = useMemo(
		(): ConversationDockLinks => ({ appendToDraft, focusComposer, focusPending }),
		[appendToDraft, focusComposer, focusPending],
	);
	return (
		<div className={styles['root']}>
			<PendingDock
				ref={pending}
				actions={actions}
				links={links}
				pending={snapshot.pending}
				plan={snapshot.plan}
				revealItem={revealItem}
				source={snapshot.conversation.source}
			/>
			<Composer
				ref={composer}
				actions={actions}
				links={links}
				revealItem={revealItem}
				snapshot={snapshot}
			/>
		</div>
	);
}
