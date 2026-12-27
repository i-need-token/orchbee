import { releaseNotesMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import { ClientUpdateButton } from '../../../../../client-update-progress';
import type { ListHoverTarget } from '../../../../../list-hover';
import {
	RELEASE_NOTE_KIND_LABELS,
	ReleaseNoteText,
	type ReleaseHighlights,
} from '../../../../../release-notes';
import { SidebarCardFrame } from '../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../sidebar-card-line/SidebarCardLine';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import styles from './RailUpdateCard.module.css';

interface RailUpdateCardProps {
	/** What the update brings, as far as the card has room; at least one kind. */
	readonly highlights: readonly ReleaseHighlights[];
	/** Opens the page of everything each version changed. */
	readonly onShowReleaseNotes: (() => void) | undefined;
	readonly onUpdate: () => void;
	/** Why the last try stopped, or null. */
	readonly reason: string | null;
	readonly signReference: React.RefObject<HTMLElement | null>;
	/** What a press does, or the step under way. */
	readonly title: string;
	readonly updating: boolean;
}

function signTargetAt(sign: HTMLElement): ListHoverTarget {
	return { element: sign, key: 'update', kind: 'card' };
}

/** The card beside Update's sign: what the update brings, the way to all of it, and Update itself. */
export function RailUpdateCard({
	highlights,
	onShowReleaseNotes,
	onUpdate,
	reason,
	signReference,
	title,
	updating,
}: RailUpdateCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const cardOf = (): React.ReactNode => (
		<>
			<SidebarCardFrame
				title={title}
				lines={highlights.map(({ entries, kind }) => (
					<SidebarCardLine key={kind} label={intl.formatMessage(RELEASE_NOTE_KIND_LABELS[kind])}>
						<ul className={styles['entries']}>
							{entries.map(({ id, language, words }) => (
								<li key={id} className={styles['entry']} lang={language}>
									<ReleaseNoteText spans={words} />
								</li>
							))}
						</ul>
					</SidebarCardLine>
				))}
			>
				{reason === null ? null : <span className={styles['reason']}>{reason}</span>}
			</SidebarCardFrame>
			<div className={styles['actions']}>
				{onShowReleaseNotes === undefined ? null : (
					<Button size='sm' type='button' variant='outline' onClick={onShowReleaseNotes}>
						{intl.formatMessage(releaseNotesMessages.viewAll)}
					</Button>
				)}
				<ClientUpdateButton updating={updating} onUpdate={onUpdate} />
			</div>
		</>
	);
	return (
		<SidebarHoverCard
			cardOf={cardOf}
			column='[data-slot="workbench-rail"]'
			listReference={signReference}
			targetAt={signTargetAt}
		/>
	);
}
