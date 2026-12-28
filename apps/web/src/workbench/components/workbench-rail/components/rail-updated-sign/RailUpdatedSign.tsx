import { useMemoizedFn } from '@orchbee/foundation/react';
import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { chooseReleaseHighlights, useUpdatedNotes } from '../../../../../release-notes';
import { RailDoor } from '../rail-door/RailDoor';
import { RailUpdateCard } from '../rail-update-card/RailUpdateCard';
import { RailUpdatedClose } from './components/rail-updated-close/RailUpdatedClose';

interface RailUpdatedSignProps {
	readonly onShowReleaseNotes: (() => void) | undefined;
	/** The person has looked at what the version changed, or closed the card that says it. */
	readonly onTold: () => void;
	/** The version this device was last told of; null where it kept no record yet. */
	readonly since: string | null;
	readonly version: string;
}

/**
 * The quiet sign that Orchbee was updated as it was opened, which nobody pressed Update for: in the
 * place of Update's sign, a door to what each version changed, with the card Update's sign has. It
 * stands until the person has looked at either or closed the card.
 */
export function RailUpdatedSign({
	onShowReleaseNotes,
	onTold,
	since,
	version,
}: RailUpdatedSignProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const signReference = React.useRef<HTMLButtonElement>(null);
	const notes = useUpdatedNotes(since, version);
	const highlights = React.useMemo(() => chooseReleaseHighlights(notes), [notes]);
	const title = intl.formatMessage(releaseNotesMessages.updated, { version });
	const showAll = useMemoizedFn((): void => {
		onShowReleaseNotes?.();
		onTold();
	});
	return (
		<>
			<RailDoor
				ref={signReference}
				hasCard={highlights.length > 0}
				icon='book'
				label={title}
				marked
				slot='workbench-rail-updated'
				onPress={showAll}
			/>
			{highlights.length === 0 ? null : (
				<RailUpdateCard
					action={<RailUpdatedClose onClose={onTold} />}
					highlights={highlights}
					signReference={signReference}
					title={title}
					onShowReleaseNotes={onShowReleaseNotes === undefined ? undefined : showAll}
				/>
			)}
		</>
	);
}
