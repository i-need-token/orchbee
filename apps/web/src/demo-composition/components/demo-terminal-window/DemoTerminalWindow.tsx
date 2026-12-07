import type { ActionDisposable, ActionRuntime } from '@orchbee/actions';
import type { SettingsPlatform, TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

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
	/** The visitor's own system, whose window controls the window shows. */
	readonly system: SettingsPlatform;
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
 * A window of the person's own terminal app over the same Session, as a current terminal app on the
 * visitor's system draws it, under the window controls of that system. On Windows it is
 * Windows Terminal, whose title bar is its Tab strip: the one Tab, on the terminal's background,
 * holds the title the terminal's program sets. Elsewhere the terminal's background runs up under
 * the title bar, which shows that title centered. In it a shell runs, where `orchbee` and its
 * commands run, drawn by the real terminal renderer as the Workbench draws its terminals.
 */
export function DemoTerminalWindow({
	actionRuntime,
	focused,
	presentationId,
	session,
	system,
}: DemoTerminalWindowProps): ReactNode {
	const [captionInlineSize, setCaptionInlineSize] = useState(0);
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
			data-system={system}
			style={{
				'--ob-comp-demo-terminal-background': cssColor(background),
				'--ob-comp-workbench-window-caption-inline-size': `${captionInlineSize}px`,
			}}
		>
			<div className={styles['titleBar']}>
				{system === 'windows' ? (
					<div className={styles['tabs']}>
						<span className={styles['tab']}>
							<span className={styles['title']}>{title}</span>
							<svg aria-hidden='true' className={styles['glyph']} viewBox='0 0 16 16'>
								<path d='M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5' strokeWidth='1' />
							</svg>
						</span>
						<svg aria-hidden='true' className={styles['glyph']} viewBox='0 0 16 16'>
							<path d='M8 3V13M3 8H13' strokeWidth='1' />
						</svg>
						<svg aria-hidden='true' className={styles['glyph']} viewBox='0 0 16 16'>
							<path d='M4.5 6.25L8 9.75L11.5 6.25' strokeWidth='1' />
						</svg>
					</div>
				) : (
					<span className={styles['title']}>{title}</span>
				)}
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
			<DemoWindowControls onCaptionInlineSize={setCaptionInlineSize} system={system} />
		</div>
	);
}
