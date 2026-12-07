import { useMemoizedFn } from '@orchbee/foundation/react';
import { PopupContainerProvider, TooltipProvider } from '@orchbee/ui/components';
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

/** The longest the windows wait for the terminal window's rows before they show without them. */
const ROWS_WAIT_MILLISECONDS = 3_000;

/** The part of the terminal window's height below its last whole row, of one episode's window. */
interface TerminalSpare {
	readonly blockSize: number;
	readonly episode: number;
}

export interface DemoPairProps {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly onReload: () => void;
	/** This computer's Sessions, which the Desktop window's Session switcher lists. */
	readonly sessions: WorkbenchSessions;
	readonly tour: DemoTour;
}

/** No Server backs the demo's Session, so its connection never ends and nothing holds a reload back. */
const NEVER = { getSnapshot: () => false, subscribe: () => () => undefined };

/**
 * The demo inside another page's frame, which words and steers the story: the Desktop window and,
 * beside it, a terminal window over the same Session, each on a panel of its own color. The panels
 * share the stage in thirds: the window a step is about takes two and the other one. Each window
 * shows its corner and left side clear of its panel, which cuts it off on the right and at the
 * bottom. Both windows are a Mac's, whatever system the visitor's is. The Desktop window is
 * Desktop's own, under the window controls a Mac draws over it, and shows as the focused window.
 * The terminal window is a current terminal app's, which takes the Session's theme as one that
 * follows its system does, and runs the real terminal interface, or for the command line a shell.
 * The Desktop window can close while the Agents work on, leaving the terminal window's panel the
 * whole stage, and open again; for the review its own panel takes the whole stage, and it hides its
 * Sidebar, so its File Bar shows. What a step is about stays bright while the rest dims faintly,
 * and the cursor keeps to what each window shows. Neither window takes the visitor's pointer, keys
 * or focus: only the tour drives them.
 */
export function DemoPair({
	applicationLocaleSource,
	onReload,
	sessions,
	tour,
}: DemoPairProps): ReactNode {
	const stage = useSyncExternalStore(tour.subscribe, tour.stage);
	// The Desktop window opens its popups within itself, as Desktop's own window holds them.
	const [popups, setPopups] = useState<HTMLElement | null>(null);
	// The part of the terminal window's height below its last whole row, which its frame gives back,
	// as the terminal window last laid its rows out, and the episode whose window that was.
	const [terminalSpare, setTerminalSpare] = useState<TerminalSpare | null>(null);
	const { episode } = stage;
	const rowsLaidOut = episode !== null && terminalSpare?.episode === episode.id;

	// The windows show once the terminal window has laid its rows out, so its frame stands still as
	// they show; should its renderer be slow to start, they show without them.
	useEffect(() => {
		if (episode === null) return;
		if (rowsLaidOut) {
			tour.shown(episode.id);
			return;
		}
		const timer = setTimeout(() => {
			tour.shown(episode.id);
		}, ROWS_WAIT_MILLISECONDS);
		return () => {
			clearTimeout(timer);
		};
	}, [episode, rowsLaidOut, tour]);

	const takeTerminalSpare = useMemoizedFn((blockSize: number): void => {
		if (episode === null) return;
		const { id } = episode;
		setTerminalSpare((previous) =>
			previous?.episode === id && previous.blockSize === blockSize
				? previous
				: { blockSize, episode: id },
		);
	});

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
										windowControls='leading'
									/>
								</PopupContainerProvider>
							)}
							<div className={styles['popups']} ref={setPopups} />
							<DemoWindowControls />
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
						style={{
							'--ob-comp-demo-pair-terminal-spare-block-size': `${terminalSpare?.blockSize ?? 0}px`,
						}}
					>
						<div className={styles['terminalWindow']} inert>
							{episode === null ? null : (
								<ProjectedTerminalSurfaceCapabilityContext.Provider
									value={episode.runtime.terminalSurfaceCapability}
								>
									<TooltipProvider>
										<DemoTerminalWindow
											actionRuntime={episode.runtime.actionRuntime}
											edgeCovered
											focused={terminalFocused}
											key={`${episode.id}:${shell ? 'cli' : 'tui'}`}
											onSpareBlockSize={takeTerminalSpare}
											presentationId={shell ? episode.runtime.story.cli : episode.runtime.story.tui}
											session={episode.runtime.session}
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
