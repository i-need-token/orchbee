import { TooltipProvider } from '@orchbee/ui/components';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import type { ApplicationLocaleSource } from '../../../application-locale';
import { ApplicationLocaleProvider } from '../../../application-locale-provider';
import {
	ProjectedTerminalSurfaceCapabilityContext,
	WorkbenchClientApplication,
} from '../../../workbench-client';
import type { DemoTour } from '../../DemoTour';
import { DemoCursor } from '../demo-cursor/DemoCursor';
import { DemoFailure } from '../demo-failure/DemoFailure';
import { DemoResume } from '../demo-resume/DemoResume';
import { DemoSpotlight } from '../demo-spotlight/DemoSpotlight';
import { DemoTerminalWindow } from '../demo-terminal-window/DemoTerminalWindow';

import styles from './DemoPair.module.css';

export interface DemoPairProps {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly onReload: () => void;
	readonly tour: DemoTour;
}

/**
 * The demo inside another page's frame, which words and steers the story: the Desktop window and,
 * beside it, a terminal window over the same Session, each on a panel of its own color. The panels
 * share the stage in thirds: the window a step is about takes two and the other one. Each window
 * shows its corner and left side clear of its panel, which cuts it off on the right and at the
 * bottom. The terminal window keeps a dark terminal of its own and runs the real terminal
 * interface, or for the command line a shell. The Desktop window can close while the Agents work
 * on, leaving the terminal window's panel the whole stage, and open again; for the review its own
 * panel takes the whole stage, and it hides its Sidebar, so its File Bar shows. What a step is
 * about stays bright while the rest dims faintly, and the cursor keeps to what each window shows.
 * The Desktop window takes no pointer, key or focus. The terminal window takes them: a visitor who
 * clicks into it may type there, and a button on it gives it back to the tour.
 */
export function DemoPair({ applicationLocaleSource, onReload, tour }: DemoPairProps): ReactNode {
	const stage = useSyncExternalStore(tour.subscribe, tour.stage);
	const { episode } = stage;

	useEffect(() => {
		if (episode !== null) tour.shown(episode.id);
	}, [episode, tour]);

	const shell = stage.window === 'cli';
	return (
		<ApplicationLocaleProvider source={applicationLocaleSource}>
			<div
				className={styles['pair']}
				data-desk={stage.desk === 'focus' ? undefined : stage.desk}
				data-fading={stage.fading || undefined}
				data-slot='demo-page'
				data-theme='light'
				data-window={stage.window}
				ref={tour.attachStage}
			>
				<div className={styles['desk']} data-demo-shown=''>
					<div
						className={styles['frame']}
						data-color-theme={stage.colorTheme ?? undefined}
						data-theme={stage.theme ?? 'light'}
					>
						<div
							className={styles['deskWindow']}
							data-still={stage.still || undefined}
							inert
							ref={tour.attachWindow}
						>
							{episode === null ? null : (
								<WorkbenchClientApplication
									applicationLocaleSource={applicationLocaleSource}
									failure={<DemoFailure onReload={onReload} />}
									key={episode.id}
									router={episode.routing.router}
									terminalSurfaceCapability={episode.runtime.terminalSurfaceCapability}
								/>
							)}
						</div>
						<DemoSpotlight tour={tour} />
					</div>
				</div>
				<div className={styles['terminal']} data-demo-shown=''>
					<div className={styles['frame']} data-theme='dark' ref={tour.attachInterface}>
						<div className={styles['terminalWindow']}>
							{episode === null ? null : (
								<ProjectedTerminalSurfaceCapabilityContext.Provider
									value={episode.runtime.interfaceSurfaceCapability}
								>
									<TooltipProvider>
										<DemoTerminalWindow
											actionRuntime={episode.runtime.actionRuntime}
											key={`${episode.id}:${shell ? 'cli' : 'tui'}`}
											presentationId={shell ? episode.runtime.story.cli : episode.runtime.story.tui}
										/>
									</TooltipProvider>
								</ProjectedTerminalSurfaceCapabilityContext.Provider>
							)}
						</div>
						<DemoSpotlight tour={tour} />
					</div>
					<DemoResume tour={tour} />
				</div>
				<DemoCursor tour={tour} />
			</div>
		</ApplicationLocaleProvider>
	);
}
