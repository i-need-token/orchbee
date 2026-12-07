import type { ActionDisposable, ActionRuntime } from '@orchbee/actions';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchTerminalPresentation } from '../../../workbench';
import { ProjectedTerminalSurface, type DemoSession } from '../../../workbench-client';
import { DemoWindowControls } from '../demo-window-controls/DemoWindowControls';

import styles from './DemoTerminalWindow.module.css';

export interface DemoTerminalWindowProps {
	readonly actionRuntime: ActionRuntime;
	/** Whether the window shows as the focused one, as the window a person works in does. */
	readonly focused: boolean;
	readonly presentationId: TerminalPresentationId;
	/**
	 * The Session whose terminal the window shows, which names the terminal as its program does and
	 * gives it the background the theme sets.
	 */
	readonly session: Pick<
		DemoSession,
		'subscribeTerminalStatus' | 'terminalBackground' | 'terminalTitle'
	>;
}

const RUNNING = { kind: 'running' } as const;

function cssColor(rgb: number): string {
	return `#${rgb.toString(16).padStart(6, '0')}`;
}

function refuseBell(): boolean {
	return false;
}

function bindNothing(): ActionDisposable {
	return { dispose: () => undefined };
}

function doNothing(): void {
	// A terminal window of the person's own terminal app opens no Tab of the Workbench.
}

/**
 * A window of the person's own terminal app over the same Session, as a current terminal app on a
 * Mac draws it, under a Mac's window controls: the terminal's background runs up under the title
 * bar, which shows the title the terminal's program sets, centered. In it a shell runs, where
 * `orchbee` and its commands run, drawn by the real terminal renderer as the Workbench draws its
 * terminals.
 */
export function DemoTerminalWindow({
	actionRuntime,
	focused,
	presentationId,
	session,
}: DemoTerminalWindowProps): ReactNode {
	const title = useSyncExternalStore(session.subscribeTerminalStatus, () =>
		session.terminalTitle(presentationId),
	);
	const background = useSyncExternalStore(session.subscribeTerminalStatus, () =>
		session.terminalBackground(),
	);
	const actionScope = useMemo(
		() => actionRuntime.createScope(`demo.terminal-window:${presentationId}`),
		[actionRuntime, presentationId],
	);
	const presentation = useMemo(
		(): WorkbenchTerminalPresentation => ({
			currentCwd: null,
			lifecycle: RUNNING,
			naturalTitle: null,
			presentationId,
			title: '',
		}),
		[presentationId],
	);
	return (
		<div
			className={styles['root']}
			data-slot='demo-terminal-window'
			style={{ '--ob-comp-demo-terminal-background': cssColor(background) }}
		>
			<div className={styles['titleBar']}>
				<span className={styles['title']}>{title}</span>
			</div>
			<div className={styles['screen']}>
				<ProjectedTerminalSurface
					actionRuntime={actionRuntime}
					actionScope={actionScope}
					admitBellEffect={refuseBell}
					autoFocus={focused}
					bindActionContextProvider={bindNothing}
					createTab={doNothing}
					focusRequest={0}
					onPresentationReady={doNothing}
					presentation={presentation}
					presentationMode='active'
				/>
			</div>
			<DemoWindowControls />
		</div>
	);
}
