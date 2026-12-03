import { PopupTopInsetProvider } from '@orchbee/ui/components';
import { useSyncExternalStore, type ReactNode } from 'react';

import {
	currentWorkbenchSession,
	type WorkbenchSessions,
	type WorkbenchSessionsSnapshot,
} from '../../workbench';
import {
	WorkbenchClientApplication,
	type WorkbenchClientApplicationProps,
} from '../../workbench-client';
import {
	SessionDisconnectedStatus,
	type SessionStatusSource,
} from '../session-disconnected-status';
import { SessionStopped } from '../session-stopped';

import styles from './DesktopWorkbench.module.css';

/**
 * The window's own controls draw over this band along its top edge, as tall as the horizontal chrome
 * (`--ob-comp-workbench-horizontal-chrome-height`), so no menu or list reaches into it.
 */
const WINDOW_CONTROLS_BAND_HEIGHT = 36;
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NO_SNAPSHOT = (): WorkbenchSessionsSnapshot | null => null;

export interface DesktopWorkbenchProps extends Omit<
	WorkbenchClientApplicationProps,
	'children' | 'cover'
> {
	/** Whether the window's Session connection has ended; only loading the window again ends that. */
	readonly ended: SessionStatusSource;
	/** Whether unsaved edits hold back the reload that would reconnect the window by itself. */
	readonly heldBack: SessionStatusSource;
	/** Loads the window again, which starts its Session when it is stopped, then connects. */
	readonly onReconnect: () => void;
	/** This computer's Sessions, where the build offers the Session switcher. */
	readonly sessions: WorkbenchSessions | undefined;
	readonly windowControls: 'leading' | 'trailing';
}

/**
 * The window's Workbench and what it shows once its Session connection ends: the stopped Session's
 * page over it where the Session switcher reads that Session stopped, else the disconnected status.
 */
export function DesktopWorkbench({
	applicationLocaleSource,
	ended,
	failure,
	heldBack,
	onReconnect,
	router,
	sessions,
	terminalSurfaceCapability,
	windowControls,
}: DesktopWorkbenchProps): ReactNode {
	const disconnected = useSyncExternalStore(ended.subscribe, ended.getSnapshot);
	const snapshot = useSyncExternalStore(
		sessions?.subscribe ?? NO_SUBSCRIPTION,
		sessions?.getSnapshot ?? NO_SNAPSHOT,
	);
	const stopped =
		disconnected &&
		snapshot !== null &&
		currentWorkbenchSession(snapshot)?.state === 'stopped' &&
		sessions !== undefined
			? sessions
			: undefined;
	return (
		<div
			className={styles['root']}
			data-slot='desktop-workbench'
			data-window-controls={windowControls}
		>
			<PopupTopInsetProvider top={WINDOW_CONTROLS_BAND_HEIGHT}>
				<WorkbenchClientApplication
					applicationLocaleSource={applicationLocaleSource}
					cover={
						stopped === undefined ? undefined : (
							<SessionStopped
								onStart={onReconnect}
								sessions={stopped}
								windowControls={windowControls}
							/>
						)
					}
					failure={failure}
					router={router}
					terminalSurfaceCapability={terminalSurfaceCapability}
				>
					{stopped === undefined ? (
						<SessionDisconnectedStatus
							ended={ended}
							heldBack={heldBack}
							onReconnect={onReconnect}
						/>
					) : null}
				</WorkbenchClientApplication>
			</PopupTopInsetProvider>
		</div>
	);
}
