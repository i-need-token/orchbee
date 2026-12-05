import type { ActionDisposable, ActionRuntime } from '@orchbee/actions';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useMemo, type ReactNode } from 'react';

import type { WorkbenchTerminalPresentation } from '../../../workbench';
import { ProjectedTerminalSurface } from '../../../workbench-client';

import styles from './DemoTerminalWindow.module.css';

export interface DemoTerminalWindowProps {
	readonly actionRuntime: ActionRuntime;
	readonly presentationId: TerminalPresentationId;
}

const RUNNING = { kind: 'running' } as const;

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
 * A window of the person's own terminal app over the same Session: a shell where `orchbee` and
 * its commands run, drawn by the real terminal renderer as the Workbench draws its terminals.
 */
export function DemoTerminalWindow({
	actionRuntime,
	presentationId,
}: DemoTerminalWindowProps): ReactNode {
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
		<div className={styles['root']} data-slot='demo-terminal-window'>
			<ProjectedTerminalSurface
				actionRuntime={actionRuntime}
				actionScope={actionScope}
				admitBellEffect={refuseBell}
				autoFocus={false}
				bindActionContextProvider={bindNothing}
				createTab={doNothing}
				focusRequest={0}
				onPresentationReady={doNothing}
				presentation={presentation}
				presentationMode='active'
			/>
		</div>
	);
}
