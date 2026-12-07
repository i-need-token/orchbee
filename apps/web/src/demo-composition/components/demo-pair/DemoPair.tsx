import { PopupContainerProvider, TooltipProvider } from '@orchbee/ui/components';
import type { SettingsPlatform } from '@orchbee/workbench-client-protocol';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { ApplicationLocaleSource } from '../../../application-locale';
import { ApplicationLocaleProvider } from '../../../application-locale-provider';
import { DesktopWorkbench } from '../../../desktop-client';
import type { WorkbenchSessions } from '../../../workbench';
import { ProjectedTerminalSurfaceCapabilityContext } from '../../../workbench-client';
import type { DemoTour } from '../../DemoTour';
import { DemoCursor } from '../demo-cursor/DemoCursor';
import { DemoFailure } from '../demo-failure/DemoFailure';
import { DemoSpotlight } from '../demo-spotlight/DemoSpotlight';
import { DemoTerminalWindow } from '../demo-terminal-window/DemoTerminalWindow';
import { DemoWindowControls } from '../demo-window-controls/DemoWindowControls';

import styles from './DemoPair.module.css';

export interface DemoPairProps {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly onReload: () => void;
	/** This computer's Sessions, which the Desktop window's Session switcher lists. */
	readonly sessions: WorkbenchSessions;
	/** The visitor's own system, whose window controls the Desktop window shows. */
	readonly system: SettingsPlatform;
	readonly tour: DemoTour;
}

/** No Server backs the demo's Session, so its connection never ends and nothing holds a reload back. */
const NEVER = { getSnapshot: () => false, subscribe: () => () => undefined };

/**
 * The demo inside another page's frame, which words and steers the story: the Desktop window and,
 * beside it, a terminal window over the same Session, each on a panel of its own color. The panels
 * share the stage in thirds: the window a step is about takes two and the other one. Each window
 * shows its corner and left side clear of its panel, which cuts it off on the right and at the
 * bottom. The Desktop window is Desktop's own, under the window controls the visitor's system would
 * draw over it, and shows as the focused window. The terminal window is a current terminal app's,
 * which takes the Session's theme as one that follows its system does, and runs the real terminal
 * interface, or for the command line a shell. The Desktop window can close while the Agents work
 * on, leaving the terminal window's panel the whole stage, and open again; for the review its own
 * panel takes the whole stage, and it hides its Sidebar, so its File Bar shows. What a step is
 * about stays bright while the rest dims faintly, and the cursor keeps to what each window shows.
 * Neither window takes the visitor's pointer, keys or focus: only the tour drives them.
 */
export function DemoPair({
	applicationLocaleSource,
	onReload,
	sessions,
	system,
	tour,
}: DemoPairProps): ReactNode {
	const stage = useSyncExternalStore(tour.subscribe, tour.stage);
	const [captionInlineSize, setCaptionInlineSize] = useState(0);
	// The Desktop window opens its popups within itself, as Desktop's own window holds them.
	const [popups, setPopups] = useState<HTMLElement | null>(null);
	const { episode } = stage;

	useEffect(() => {
		if (episode !== null) tour.shown(episode.id);
	}, [episode, tour]);

	const shell = stage.window === 'cli';
	// The window a step is about shows as the focused one, as the window a person works in does.
	const terminalFocused =
		stage.window !== 'desktop' || stage.desk === 'aside' || stage.desk === 'closed';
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
							style={{
								'--ob-comp-workbench-window-caption-inline-size': `${captionInlineSize}px`,
							}}
						>
							{episode === null ? null : (
								<PopupContainerProvider container={popups}>
									<DesktopWorkbench
										applicationLocaleSource={applicationLocaleSource}
										ended={NEVER}
										failure={<DemoFailure onReload={onReload} />}
										heldBack={NEVER}
										key={episode.id}
										onReconnect={onReload}
										router={episode.routing.router}
										sessions={sessions}
										terminalSurfaceCapability={episode.runtime.terminalSurfaceCapability}
										windowControls={system === 'macos' ? 'leading' : 'trailing'}
									/>
								</PopupContainerProvider>
							)}
							<div className={styles['popups']} ref={setPopups} />
							<DemoWindowControls onCaptionInlineSize={setCaptionInlineSize} system={system} />
						</div>
						<DemoSpotlight tour={tour} />
					</div>
				</div>
				<div className={styles['terminal']} data-demo-shown=''>
					<div
						className={styles['frame']}
						data-color-theme={stage.colorTheme ?? undefined}
						data-theme={stage.theme ?? 'light'}
						ref={tour.attachInterface}
					>
						<div className={styles['terminalWindow']} inert>
							{episode === null ? null : (
								<ProjectedTerminalSurfaceCapabilityContext.Provider
									value={episode.runtime.terminalSurfaceCapability}
								>
									<TooltipProvider>
										<DemoTerminalWindow
											actionRuntime={episode.runtime.actionRuntime}
											focused={terminalFocused}
											key={`${episode.id}:${shell ? 'cli' : 'tui'}`}
											presentationId={shell ? episode.runtime.story.cli : episode.runtime.story.tui}
											session={episode.runtime.session}
											system={system}
										/>
									</TooltipProvider>
								</ProjectedTerminalSurfaceCapabilityContext.Provider>
							)}
						</div>
						<DemoSpotlight tour={tour} />
					</div>
				</div>
				<DemoCursor tour={tour} />
			</div>
		</ApplicationLocaleProvider>
	);
}
