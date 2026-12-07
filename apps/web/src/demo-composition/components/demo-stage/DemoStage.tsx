import { PopupContainerProvider } from '@orchbee/ui/components';
import type { SettingsPlatform } from '@orchbee/workbench-client-protocol';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { ApplicationLocaleSource } from '../../../application-locale';
import { ApplicationLocaleProvider } from '../../../application-locale-provider';
import { WorkbenchClientApplication } from '../../../workbench-client';
import type { DemoTour } from '../../DemoTour';
import { DemoCursor } from '../demo-cursor/DemoCursor';
import { DemoFailure } from '../demo-failure/DemoFailure';
import { DemoNote } from '../demo-note/DemoNote';
import { DemoRail } from '../demo-rail/DemoRail';
import { DemoTerminalWindow } from '../demo-terminal-window/DemoTerminalWindow';

import styles from './DemoStage.module.css';

export interface DemoStageProps {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly onReload: () => void;
	/** The visitor's own system, whose window controls the terminal window shows. */
	readonly system: SettingsPlatform;
	readonly tour: DemoTour;
}

/**
 * The demo's own page: a window that shows the real Workbench, or a terminal over the same Session,
 * the tour's cursor and notes over it, and the tour's rail below. The window only plays: it is
 * inert, so no pointer, key or focus of the visitor's reaches it, only the tour's. The page keeps
 * its light look; the window takes the theme the Workbench's settings choose.
 */
export function DemoStage({
	applicationLocaleSource,
	onReload,
	system,
	tour,
}: DemoStageProps): ReactNode {
	const stage = useSyncExternalStore(tour.subscribe, tour.stage);
	// The window opens the Workbench's popups within itself, as Desktop's own window holds them.
	const [popups, setPopups] = useState<HTMLElement | null>(null);
	const { episode } = stage;

	useEffect(() => {
		if (episode !== null) tour.shown(episode.id);
	}, [episode, tour]);

	let cover: ReactNode = undefined;
	if (episode !== null && stage.window !== 'desktop') {
		const { runtime } = episode;
		cover = (
			<DemoTerminalWindow
				actionRuntime={runtime.actionRuntime}
				focused
				key={stage.window}
				presentationId={stage.window === 'tui' ? runtime.story.tui : runtime.story.cli}
				session={runtime.session}
				system={system}
			/>
		);
	}

	return (
		<ApplicationLocaleProvider source={applicationLocaleSource}>
			<div className={styles['page']} data-slot='demo-page' data-theme='light'>
				<div className={styles['stage']} ref={tour.attachStage}>
					<div
						className={styles['window']}
						data-color-theme={stage.colorTheme ?? undefined}
						data-fading={stage.fading || undefined}
						data-still={stage.still || undefined}
						data-theme={stage.theme ?? 'light'}
						data-window={stage.window}
						inert
						ref={tour.attachWindow}
					>
						{episode === null ? null : (
							<PopupContainerProvider container={popups}>
								<WorkbenchClientApplication
									applicationLocaleSource={applicationLocaleSource}
									cover={cover}
									failure={<DemoFailure onReload={onReload} />}
									key={episode.id}
									router={episode.routing.router}
									terminalSurfaceCapability={episode.runtime.terminalSurfaceCapability}
								/>
							</PopupContainerProvider>
						)}
						<div className={styles['popups']} ref={setPopups} />
					</div>
					<DemoNote tour={tour} />
					<DemoCursor tour={tour} />
				</div>
				<DemoRail tour={tour} />
			</div>
		</ApplicationLocaleProvider>
	);
}
