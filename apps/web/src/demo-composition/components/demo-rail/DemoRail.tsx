import { useOrchbeeIntl, websiteDemoMessages } from '@orchbee/i18n';
import { useSyncExternalStore, type ReactNode } from 'react';

import type { DemoWindowMode } from '../../../workbench-client';
import type { DemoTour } from '../../DemoTour';

import styles from './DemoRail.module.css';

export interface DemoRailProps {
	readonly tour: DemoTour;
}

const WINDOWS: readonly {
	readonly label: typeof websiteDemoMessages.railDesktop;
	readonly mode: DemoWindowMode;
}[] = [
	{ label: websiteDemoMessages.railDesktop, mode: 'desktop' },
	{ label: websiteDemoMessages.railTerminal, mode: 'tui' },
	{ label: websiteDemoMessages.railCli, mode: 'cli' },
];

/** The tour's controls under the window: play and pause, its chapters, the window, and its theme. */
export function DemoRail({ tour }: DemoRailProps): ReactNode {
	const intl = useOrchbeeIntl();
	const rail = useSyncExternalStore(tour.subscribe, tour.rail);
	let playLabel = intl.formatMessage(websiteDemoMessages.railPlay);
	if (rail.takenOver) playLabel = intl.formatMessage(websiteDemoMessages.resume);
	else if (rail.playing) playLabel = intl.formatMessage(websiteDemoMessages.railPause);
	return (
		<nav
			aria-label={intl.formatMessage(websiteDemoMessages.railLabel)}
			className={styles['root']}
			data-demo-rail=''
		>
			<div className={styles['start']}>
				<button
					aria-label={rail.takenOver ? undefined : playLabel}
					className={styles['play']}
					data-resume={rail.takenOver || undefined}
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
					{rail.takenOver ? <span>{playLabel}</span> : null}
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
			<div className={styles['end']}>
				<div
					aria-label={intl.formatMessage(websiteDemoMessages.railWindow)}
					className={styles['windows']}
					role='radiogroup'
				>
					{WINDOWS.map(({ label, mode }) => (
						<button
							aria-checked={rail.window === mode}
							className={styles['window']}
							data-demo-window-mode={mode}
							key={mode}
							onClick={(event) => tour.chooseWindow(mode, event.nativeEvent.isTrusted)}
							role='radio'
							type='button'
						>
							{intl.formatMessage(label)}
						</button>
					))}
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
			</div>
		</nav>
	);
}
