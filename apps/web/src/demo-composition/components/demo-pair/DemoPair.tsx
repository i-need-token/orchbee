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
 * over its right side, a terminal window over the same Session, on that page's backdrop. The stage's
 * edges cut both cleanly, and each shows its left side and part of its middle. The terminal window
 * keeps a dark terminal of its own and runs the terminal interface, a stand-in drawn by the demo
 * until the real one runs here. The Desktop window can close while the Agents work on, and open
 * again in front; while it is closed, and once the story turns to the terminal, the terminal window
 * takes the stage, where it waits behind the Desktop window opened again until it comes forward to
 * its place. For the command line it stands whole in the middle as a shell. What a step is about
 * stays bright while the rest dims faintly, and the cursor keeps to what each window shows. Neither
 * window takes pointer, key or focus.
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
				data-desk={stage.desk === 'behind' ? undefined : stage.desk}
				data-fading={stage.fading || undefined}
				data-slot='demo-page'
				data-theme='light'
				data-window={stage.window}
				ref={tour.attachStage}
			>
				<div className={styles['desk']}>
					<div
						className={styles['deskWindow']}
						data-color-theme={stage.colorTheme ?? undefined}
						data-still={stage.still || undefined}
						data-theme={stage.theme ?? 'light'}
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
					<div className={styles['shown']} data-demo-shown='' />
					<DemoSpotlight tour={tour} />
				</div>
				<div className={styles['terminal']} data-theme='dark' ref={tour.attachInterface}>
					<div className={styles['terminalWindow']} inert>
						{episode === null ? null : (
							<ProjectedTerminalSurfaceCapabilityContext.Provider
								value={episode.runtime.interfaceSurfaceCapability}
							>
								<TooltipProvider>
									{/* The terminal interface here is DemoTuiProgram, a stand-in that
									    WASM step 10's WasmTuiProgram replaces. */}
									<DemoTerminalWindow
										actionRuntime={episode.runtime.actionRuntime}
										key={`${episode.id}:${shell ? 'cli' : 'tui'}`}
										presentationId={shell ? episode.runtime.story.cli : episode.runtime.story.tui}
									/>
								</TooltipProvider>
							</ProjectedTerminalSurfaceCapabilityContext.Provider>
						)}
					</div>
					<div className={styles['shown']} data-demo-shown='' />
					<DemoSpotlight tour={tour} />
				</div>
				<DemoCursor tour={tour} />
			</div>
		</ApplicationLocaleProvider>
	);
}
