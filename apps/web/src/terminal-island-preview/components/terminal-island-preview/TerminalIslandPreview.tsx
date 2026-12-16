import type { ActionDisposable, ActionRuntime, ActionScope } from '@orchbee/actions';
import { TerminalPresentationIdSchema } from '@orchbee/workbench-client-protocol';
import { type ReactNode, useSyncExternalStore } from 'react';

import type { WorkbenchTerminalPresentation } from '../../../workbench';
import { ProjectedTerminalSurface, TerminalIsland } from '../../../workbench-client';
import type { PreviewTerminal } from '../../PreviewTerminal';
import styles from './TerminalIslandPreview.module.css';

interface TerminalIslandPreviewProps {
	readonly actionRuntime: ActionRuntime;
	readonly scopes: {
		readonly island: ActionScope;
		readonly large: ActionScope;
		readonly panel: ActionScope;
		readonly watch: ActionScope;
	};
	readonly terminal: PreviewTerminal;
}

/** Every surface shows the preview's one terminal, so they share its Presentation. */
const PRESENTATION: WorkbenchTerminalPresentation = {
	currentCwd: null,
	lifecycle: { kind: 'running' },
	naturalTitle: null,
	presentationId: TerminalPresentationIdSchema.parse('terminal-island-preview'),
	title: 'preview agent',
};

/**
 * One terminal as a Panel shows it, which sizes it while it holds the control, and as three islands
 * show it: narrower than the terminal and taking input at a request, narrower and only watching,
 * and larger than the terminal and taking input. The root states the terminal's size and how many
 * sizes a surface without the control asked for, which the islands never do.
 */
export function TerminalIslandPreview({
	actionRuntime,
	scopes,
	terminal,
}: TerminalIslandPreviewProps): ReactNode {
	const readout = useSyncExternalStore(
		(listener) => terminal.subscribe(listener),
		() => {
			const { columns, rows } = terminal.geometry;
			return `${String(columns)}x${String(rows)}/${String(terminal.unsizedRequests)}`;
		},
	);
	const [size, unsized] = readout.split('/');
	return (
		<div className={styles['root']} data-terminal-size={size} data-unsized-requests={unsized}>
			<div className={styles['frame']} data-preview-surface='panel'>
				<PreviewSurface actionRuntime={actionRuntime} actionScope={scopes.panel} />
			</div>
			<div className={styles['islands']}>
				<div className={styles['frame']} data-preview-surface='island'>
					<TerminalIsland takesInput>
						<PreviewSurface actionRuntime={actionRuntime} actionScope={scopes.island} />
					</TerminalIsland>
				</div>
				<div className={styles['frame']} data-preview-surface='watch'>
					<TerminalIsland takesInput={false}>
						<PreviewSurface actionRuntime={actionRuntime} actionScope={scopes.watch} />
					</TerminalIsland>
				</div>
			</div>
			<div className={styles['frame']} data-preview-surface='large'>
				<TerminalIsland takesInput>
					<PreviewSurface actionRuntime={actionRuntime} actionScope={scopes.large} />
				</TerminalIsland>
			</div>
		</div>
	);
}

/** The terminal's surface as a Panel renders it, with no Workbench around it to call. */
function PreviewSurface({
	actionRuntime,
	actionScope,
}: {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
}): ReactNode {
	return (
		<ProjectedTerminalSurface
			actionRuntime={actionRuntime}
			actionScope={actionScope}
			admitBellEffect={refuseBell}
			autoFocus={false}
			bindActionContextProvider={bindNothing}
			createTab={doNothing}
			focusRequest={0}
			onPresentationReady={doNothing}
			presentation={PRESENTATION}
			presentationMode='active'
		/>
	);
}

function refuseBell(): boolean {
	return false;
}

function bindNothing(): ActionDisposable {
	return { dispose: doNothing };
}

function doNothing(): void {}
