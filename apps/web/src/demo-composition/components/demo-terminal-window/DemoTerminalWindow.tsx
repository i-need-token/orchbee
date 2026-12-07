import type { ActionDisposable, ActionRuntime } from '@orchbee/actions';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { WorkbenchTerminalPresentation } from '../../../workbench';
import { ProjectedTerminalSurface, type DemoSession } from '../../../workbench-client';
import { DemoWindowControls } from '../demo-window-controls/DemoWindowControls';

import styles from './DemoTerminalWindow.module.css';
import { useSpareBlockSize } from './hooks/useSpareBlockSize';

export interface DemoTerminalWindowProps {
	readonly actionRuntime: ActionRuntime;
	/**
	 * Whether a frame draws its edge over the window's sides and bottom, one border wide, which the
	 * terminal's cells then keep clear of.
	 */
	readonly edgeCovered?: boolean | undefined;
	/** Whether the window shows as the focused one, as the window a person works in does. */
	readonly focused: boolean;
	/**
	 * Takes the part of the window's height its terminal's rows leave over, below the last whole row,
	 * which the window's frame gives back so the window ends just after that row.
	 */
	readonly onSpareBlockSize?: ((blockSize: number) => void) | undefined;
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
 * terminals, its cells a little clear of the window's edges on every side, as Ghostty sets them.
 */
export function DemoTerminalWindow({
	actionRuntime,
	edgeCovered = false,
	focused,
	onSpareBlockSize,
	presentationId,
	session,
}: DemoTerminalWindowProps): ReactNode {
	const screen = useRef<HTMLDivElement>(null);
	useSpareBlockSize(screen, onSpareBlockSize);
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
			data-edge-covered={edgeCovered || undefined}
			data-slot='demo-terminal-window'
			style={{ '--ob-comp-demo-terminal-background': cssColor(background) }}
		>
			<div className={styles['titleBar']}>
				<span className={styles['title']}>{title}</span>
			</div>
			<div className={styles['screen']} ref={screen}>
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
