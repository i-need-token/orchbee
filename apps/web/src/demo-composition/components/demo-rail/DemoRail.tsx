import { useOrchbeeIntl, websiteDemoMessages } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoRail.module.css';

export interface DemoRailProps {
	readonly tour: DemoTour;
}

/** The tour's controls under the window: play and pause, its chapters, and the window's theme. */
export function DemoRail({ tour }: DemoRailProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rail = useSyncExternalStore(tour.subscribe, tour.rail);
	return (
		<nav aria-label={intl.formatMessage(websiteDemoMessages.railLabel)} className={styles['root']}>
			<div className={styles['start']}>
				<button
					aria-label={intl.formatMessage(
						rail.playing ? websiteDemoMessages.railPause : websiteDemoMessages.railPlay,
					)}
					className={styles['play']}
					onClick={tour.togglePlay}
					type='button'
				>
					<svg aria-hidden='true' className={styles['glyph']} viewBox='0 0 12 12'>
						{rail.playing ? (
							<path d='M2.5 1.5h2.4v9H2.5zm4.6 0h2.4v9H7.1z' />
						) : (
							<path d='M3 1.3v9.4L10.4 6z' />
						)}
					</svg>
				</button>
				<ol
					aria-label={intl.formatMessage(websiteDemoMessages.railChapters)}
					className={styles['chapters']}
				>
					{rail.chapters.map((name, index) => (
						<li key={name.id}>
							<button
								aria-current={index === rail.chapter ? 'step' : undefined}
								className={styles['chapter']}
								onClick={() => tour.chooseChapter(index)}
								type='button'
							>
								<span className={styles['number']}>{index + 1}</span>
								<span className={styles['name']}>{intl.formatMessage(name)}</span>
							</button>
						</li>
					))}
				</ol>
			</div>
			<button
				aria-label={intl.formatMessage(websiteDemoMessages.railDark)}
				aria-pressed={rail.dark}
				className={styles['dark']}
				onClick={tour.toggleDark}
				type='button'
			>
				<svg aria-hidden='true' className={styles['glyph']} viewBox='0 0 16 16'>
					<path d='M13.6 9.9A5.8 5.8 0 0 1 6.1 2.4a5.8 5.8 0 1 0 7.5 7.5z' />
				</svg>
			</button>
		</nav>
	);
}
