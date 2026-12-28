import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Dialog, DialogContent } from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type { TurnChanges } from '../../../../../agent-conversation-policy';
import type { ConversationDisclosure } from '../../../../ConversationDisclosure';
import type { ChangesWindowPlace } from '../../../../ShownChanges';
import { giveListKeys } from '../../utils/giveListKeys';
import type { MessageQuotes } from '../conversation-dock/types/dock-parts';
import styles from './ChangesWindow.module.css';
import { ChangesReader } from './components/changes-reader/ChangesReader';

/** What the window shows, and where it opened. */
export interface ShownChangesWindow {
	readonly place: ChangesWindowPlace;
	/** What the turn changed, as far as it has gone. */
	readonly told: TurnChanges;
}

interface ChangesWindowProps {
	/** Holds the files whose changes the person folded, and the changes they show all of. */
	readonly disclosure: ConversationDisclosure;
	readonly quotes: MessageQuotes;
	/** Null while the window does not show. */
	readonly shown: ShownChangesWindow | null;
	/** What had the keys before, which takes them back; null for nothing that is still there. */
	readonly keysBack: () => HTMLElement | null;
	readonly onClose: () => void;
}

/**
 * All that a turn changed, large over the page for one look: as near to the conversation's own middle
 * as the page has room, so that the eyes stay where they were, with everything under it dimmed. It
 * can only be read and closed, by its button, Escape or a press beside it, and leaves the
 * conversation as it was. What opens a file from it, or adds some of its lines to the next message,
 * closes it first, as the person goes on under it.
 */
export function ChangesWindow({
	disclosure,
	keysBack,
	onClose,
	quotes,
	shown,
}: ChangesWindowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const room = useRef<HTMLDivElement>(null);
	/** What the person chose that takes them on from the window. */
	const next = useRef<(() => void) | null>(null);
	// It keeps what it shows while it fades out.
	const [kept, setKept] = useState(shown);
	if (shown !== null && shown !== kept) setKept(shown);
	const finalFocus = (): HTMLElement | false => {
		const run = next.current;
		next.current = null;
		const back = keysBack();
		if (run === null) return back ?? false;
		// What it goes on to takes the keys itself, from where they were.
		back?.focus({ preventScroll: true });
		run();
		return false;
	};
	if (kept === null) return null;
	const { place, told } = kept;
	const [first] = told.files;
	const only = told.files.length === 1 ? first : undefined;
	return (
		<Dialog
			open={shown !== null}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent
				aria-label={
					only?.place.name ??
					intl.formatMessage(agentConversationMessages.changesTitle, {
						count: told.files.length,
					})
				}
				className={styles['root']}
				finalFocus={finalFocus}
				initialFocus={() => {
					giveListKeys(room.current);
					return false;
				}}
				showCloseButton={false}
				style={
					{
						'--ob-comp-agent-conversation-changes-middle': `${String(place.middle)}%`,
					} satisfies React.CSSProperties
				}
			>
				<ChangesReader
					disclosure={disclosure}
					opened={place}
					quotes={quotes}
					room={room}
					told={told}
					onClose={onClose}
					onGoOn={(run) => {
						next.current = run;
						onClose();
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}
