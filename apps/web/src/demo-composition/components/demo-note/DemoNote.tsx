import { useOrchbeeIntl } from '@orchbee/i18n';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoNote.module.css';

export interface DemoNoteProps {
	readonly tour: DemoTour;
}

/** How often a shown note follows its target, which can move as the window lays itself out. */
const FOLLOW_MILLISECONDS = 200;

/**
 * The tour's note beside the element it names, or the key it presses, which it places beside its
 * target and keeps there as the window lays itself out. Screen readers hear each note as it shows.
 */
export function DemoNote({ tour }: DemoNoteProps): ReactNode {
	const intl = useOrchbeeIntl();
	const note = useSyncExternalStore(tour.subscribe, tour.note);
	const bubbleRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const bubble = bubbleRef.current;
		if (bubble === null || note === null) return undefined;
		const place = (): void => {
			const point = tour.placeNote(note.content, {
				height: bubble.offsetHeight,
				width: bubble.offsetWidth,
			});
			bubble.toggleAttribute('data-placed', point !== null);
			if (point === null) return;
			bubble.style.setProperty('--ob-comp-demo-note-inline-start', `${Math.round(point.x)}px`);
			bubble.style.setProperty('--ob-comp-demo-note-block-start', `${Math.round(point.y)}px`);
		};
		place();
		const timer = window.setInterval(place, FOLLOW_MILLISECONDS);
		return () => window.clearInterval(timer);
	}, [note, tour]);

	const content = note?.content ?? null;
	return (
		<div aria-live='polite' className={styles['region']} data-slot='demo-note' role='status'>
			{note === null || content === null ? null : (
				<div className={styles['bubble']} data-kind={content.kind} key={note.id} ref={bubbleRef}>
					{content.kind === 'key' ? (
						<kbd className={styles['key']}>{content.label}</kbd>
					) : (
						intl.formatMessage(content.message)
					)}
				</div>
			)}
		</div>
	);
}
