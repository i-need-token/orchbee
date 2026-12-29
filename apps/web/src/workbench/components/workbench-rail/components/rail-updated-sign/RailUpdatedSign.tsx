import { useMemoizedFn } from '@orchbee/foundation/react';
import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { createHoverCardHandle, HoverCard, HoverCardTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { useUpdatedNotes } from '../../../../../release-notes';
import { UpdateNotesCard } from '../../../update-notes-card/UpdateNotesCard';
import { RailDoor } from '../rail-door/RailDoor';
import { RailUpdatedClose } from './components/rail-updated-close/RailUpdatedClose';

interface RailUpdatedSignProps {
	readonly onShowReleaseNotes: (() => void) | undefined;
	/** The person has looked at what the version changed, or closed the card that says it. */
	readonly onTold: () => void;
	/** The version this device was last told of; null where it kept no record yet. */
	readonly since: string | null;
	readonly version: string;
}

/** How long the pointer rests on the door before its card shows, in milliseconds. */
const CARD_DELAY = 200;

/**
 * The quiet sign that Orchbee was updated as it was opened, which nobody pressed Update for: in the
 * place of Update's sign, a door to what the version changed, with the card Update's sign has. It
 * stands until the person has looked at either or closed the card.
 */
export function RailUpdatedSign({
	onShowReleaseNotes,
	onTold,
	since,
	version,
}: RailUpdatedSignProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [card] = React.useState(() => createHoverCardHandle<null>());
	const notes = useUpdatedNotes(since, version);
	const title = intl.formatMessage(releaseNotesMessages.updated, { version });
	const showAll = useMemoizedFn((): void => {
		onShowReleaseNotes?.();
		onTold();
	});
	return (
		<>
			<HoverCardTrigger delay={CARD_DELAY} handle={card} payload={null} render={<span />}>
				<RailDoor
					hasCard={notes.length > 0}
					icon='book'
					label={title}
					marked
					slot='workbench-rail-updated'
					onPress={showAll}
				/>
			</HoverCardTrigger>
			{notes.length === 0 ? null : (
				<HoverCard handle={card} kind='sheet' side='right'>
					{() => (
						<UpdateNotesCard
							action={<RailUpdatedClose onClose={onTold} />}
							notes={notes}
							title={title}
						/>
					)}
				</HoverCard>
			)}
		</>
	);
}
