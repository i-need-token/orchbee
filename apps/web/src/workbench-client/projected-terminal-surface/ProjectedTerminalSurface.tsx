import type { WorkbenchTerminalSurfaceProps } from '../../workbench';
import type { ReactNode } from 'react';

import { WorkbenchRenderBoundary } from '../workbench-render-boundary';
import styles from './ProjectedTerminalSurface.module.css';
import { ProjectedTerminalConnectionStatus } from './components/projected-terminal-connection-status/ProjectedTerminalConnectionStatus';
import { ProjectedTerminalDisplayFailure } from './components/projected-terminal-display-failure/ProjectedTerminalDisplayFailure';
import { ProjectedTerminalLaunchFailure } from './components/projected-terminal-launch-failure/ProjectedTerminalLaunchFailure';
import { ProjectedTerminalMobileInputBar } from './components/projected-terminal-mobile-input-bar/ProjectedTerminalMobileInputBar';
import { ProjectedTerminalPasteReviewDialog } from './components/projected-terminal-paste-review-dialog/ProjectedTerminalPasteReviewDialog';
import { ProjectedTerminalPersistentStatus } from './components/projected-terminal-persistent-status/ProjectedTerminalPersistentStatus';
import { ProjectedTerminalQuotaResume } from './components/projected-terminal-quota-resume/ProjectedTerminalQuotaResume';
import { useProjectedTerminalSurface } from './hooks/useProjectedTerminalSurface';

/**
 * A surface that fails to render fails alone: its Panel shows that in its place, and every other
 * Panel and the Workbench keep running. Retry mounts the surface again, which opens a fresh
 * projection of the same terminal.
 */
export function ProjectedTerminalSurface(props: WorkbenchTerminalSurfaceProps): ReactNode {
	const { closeTerminal } = props;
	return (
		<WorkbenchRenderBoundary
			fallback={(retry) => (
				<ProjectedTerminalDisplayFailure
					onClose={closeTerminal === undefined ? null : () => closeTerminal('button')}
					onRetry={retry}
				/>
			)}
			site='terminal-surface-render'
		>
			<ProjectedTerminalSurfaceContent surfaceProps={props} />
		</WorkbenchRenderBoundary>
	);
}

function ProjectedTerminalSurfaceContent({
	surfaceProps: props,
}: {
	readonly surfaceProps: WorkbenchTerminalSurfaceProps;
}): ReactNode {
	const { presentation } = props;
	// The host's props pass through whole, so an optional capability the host adds cannot be
	// dropped by a field list kept here.
	const view = useProjectedTerminalSurface(presentation, props);
	// An ended terminal keeps its last frame but takes no input and has no control to take. One its
	// machine stopped for good takes none either, and its notice covers it whole.
	const stopped =
		view.connectionStatus?.kind === 'removed' || view.connectionStatus?.kind === 'stopped';
	const terminalShown = view.launchFailure === null && view.terminalOutcome === null && !stopped;
	const mobileInputBar = terminalShown && view.mobileInputBar;
	return (
		<>
			<div
				className={styles['terminalSurface']}
				data-projected-terminal-control={terminalShown ? view.controlPresentation : 'none'}
				data-projected-terminal-mobile-controls={mobileInputBar ? 'visible' : 'hidden'}
				data-projected-terminal-stopped={stopped ? 'true' : undefined}
				data-terminal-presentation-id={presentation.presentationId}
				data-terminal-projection-state={view.projectionState}
				ref={view.root}
			>
				{view.connectionStatus === null ? null : (
					<ProjectedTerminalConnectionStatus state={view.connectionStatus} />
				)}
				{view.launchFailure === null ? null : (
					<ProjectedTerminalLaunchFailure
						failure={view.launchFailure}
						onClose={view.closeTerminal}
						onCreateChildTerminal={view.createChildTerminal}
						onCreateTab={view.createTab}
						onRestore={view.restoreTerminal}
						restoreFolderGone={view.restoreFolderGone}
						rootRef={view.launchFailureRoot}
					/>
				)}
				<div className={styles['notices']}>
					{terminalShown && view.quotaResume !== null ? (
						<ProjectedTerminalQuotaResume
							onFocusLeft={view.takeFocusBack}
							view={view.quotaResume}
						/>
					) : null}
					{view.terminalOutcome === null ? null : (
						<ProjectedTerminalPersistentStatus
							state={{
								kind: 'ended',
								onClose: view.closeTerminal,
								onCreateChildTerminal: view.createChildTerminal,
								onCreateTab: view.createTab,
								outcome: view.terminalOutcome,
							}}
						/>
					)}
					{terminalShown && view.controlPresentation !== 'none' ? (
						<ProjectedTerminalPersistentStatus
							state={{
								cropped: view.liveCropped,
								kind: 'view-only',
								onTakeControl: view.takeControl,
								taking: view.controlPresentation === 'taking-control',
							}}
						/>
					) : null}
				</div>
				{mobileInputBar ? (
					<ProjectedTerminalMobileInputBar
						onKey={view.sendMobileKey}
						onKeyboardToggle={view.toggleMobileKeyboard}
						onModifierToggle={view.toggleMobileModifier}
						state={view.mobileInputState}
					/>
				) : null}
			</div>
			{view.pasteReview === null ? null : (
				<ProjectedTerminalPasteReviewDialog
					onApprove={view.approvePaste}
					onCancel={view.cancelPaste}
					review={view.pasteReview}
				/>
			)}
		</>
	);
}
