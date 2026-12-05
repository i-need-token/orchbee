import { projectedTerminalMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useId, useState, type ReactNode, type RefObject } from 'react';

import type {
	ProjectedTerminalEndBeforeRestart,
	ProjectedTerminalFailedDirectory,
} from '../../contexts/projected-terminal-surface-capability';
import type { ProjectedTerminalLaunchFailureView } from '../../types/projected-terminal-surface-view';
import styles from './ProjectedTerminalLaunchFailure.module.css';

/** What the terminal's machine found at the folder it was to start in, as the reason says it. */
const DIRECTORY_CAUSE_MESSAGES = {
	'directory-inaccessible': projectedTerminalMessages.launchDirectoryInaccessible,
	'directory-missing': projectedTerminalMessages.launchDirectoryMissing,
	'not-a-directory': projectedTerminalMessages.launchNotADirectory,
} as const satisfies Record<ProjectedTerminalFailedDirectory['cause'], MessageDescriptor>;

interface ProjectedTerminalLaunchFailureProps {
	readonly failure: ProjectedTerminalLaunchFailureView;
	/** Closes the terminal; null where it cannot be closed from here. */
	readonly onClose: (() => void) | null;
	/**
	 * Starts another child terminal in a child terminal's Panel, which its page offers in place of
	 * New Tab; null for a main terminal and where the Panel starts none here.
	 */
	readonly onCreateChildTerminal: (() => void) | null;
	readonly onCreateTab: () => void;
	/** Starts a held restore's terminal; null where this surface cannot. */
	readonly onRestore: ((directory: 'home' | 'saved') => Promise<void>) | null;
	/**
	 * Whether this window's last start of the held terminal in its saved folder found that folder
	 * gone, so a terminal that had ended before the restart offers the home folder too.
	 */
	readonly restoreFolderGone: boolean;
	readonly rootRef: RefObject<HTMLElement | null>;
}

/**
 * Takes keyboard focus itself rather than a button, so a key typed as it appears runs nothing.
 * Nothing here retries by itself: a person opens another Tab, or for a child terminal another child
 * terminal, or closes this terminal, and a held restore starts only when a person asks for it again
 * or in the home folder, or reopens a terminal that had ended before the restart, which also starts
 * in the home folder once a Reopen found its folder gone.
 */
export function ProjectedTerminalLaunchFailure({
	failure,
	onClose,
	onCreateChildTerminal,
	onCreateTab,
	onRestore,
	restoreFolderGone,
	rootRef,
}: ProjectedTerminalLaunchFailureProps): ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = useId();
	const [restoring, setRestoring] = useState(false);
	if (failure.kind === 'directory-unavailable' || failure.kind === 'ended-before-restart') {
		const restore = (directory: 'home' | 'saved'): void => {
			if (onRestore === null || restoring) return;
			setRestoring(true);
			void onRestore(directory).finally(() => setRestoring(false));
		};
		const ended = failure.kind === 'ended-before-restart';
		const home = (
			<Button
				data-slot='projected-terminal-held-restore-home'
				disabled={restoring}
				onClick={() => restore('home')}
				variant='outline'
			>
				{intl.formatMessage(projectedTerminalMessages.heldRestoreStartInHome)}
			</Button>
		);
		return (
			<section
				aria-busy={restoring}
				aria-labelledby={titleId}
				className={styles['root']}
				data-slot='projected-terminal-held-restore'
				ref={rootRef}
				tabIndex={-1}
			>
				<div className={styles['content']}>
					<h2 className={styles['title']} id={titleId}>
						{ended
							? intl.formatMessage(
									projectedTerminalMessages.endedBeforeRestartTitle,
									endValues(failure.end),
								)
							: intl.formatMessage(projectedTerminalMessages.heldRestoreTitle)}
					</h2>
					{failure.directory === null ? null : (
						<code className={styles['directory']}>{failure.directory}</code>
					)}
					<div className={styles['actions']}>
						{onRestore !== null && ended ? (
							<>
								<Button
									data-slot='projected-terminal-held-restore-reopen'
									disabled={restoring}
									onClick={() => restore('saved')}
								>
									{intl.formatMessage(projectedTerminalMessages.endedBeforeRestartReopen)}
								</Button>
								{restoreFolderGone ? home : null}
							</>
						) : null}
						{onRestore === null || ended ? null : (
							<>
								<Button
									data-slot='projected-terminal-held-restore-retry'
									disabled={restoring}
									onClick={() => restore('saved')}
								>
									{intl.formatMessage(projectedTerminalMessages.heldRestoreRetry)}
								</Button>
								{home}
							</>
						)}
						{onClose === null ? null : (
							<Button
								data-slot='projected-terminal-held-restore-close'
								onClick={onClose}
								variant='outline'
							>
								{intl.formatMessage(projectedTerminalMessages.launchClose)}
							</Button>
						)}
					</div>
				</div>
			</section>
		);
	}
	let reason: string | null = null;
	let detail: ReactNode = null;
	if (failure.kind === 'failed' && failure.directory !== null) {
		// The folder kept the terminal from starting, so neither its program nor its launch profile
		// is named.
		const { cause, machine, path } = failure.directory;
		reason = intl.formatMessage(DIRECTORY_CAUSE_MESSAGES[cause], {
			machine: machine.kind === 'named' ? machine.label : '',
			place: machine.kind,
		});
		detail = <code className={styles['directory']}>{path}</code>;
	} else if (failure.kind === 'failed') {
		reason = intl.formatMessage(
			failure.executable === null
				? projectedTerminalMessages.launchShellFailed
				: projectedTerminalMessages.launchExecutableFailed,
		);
		if (failure.executable !== null) {
			detail = <code className={styles['executable']}>{failure.executable}</code>;
		}
	}
	return (
		<section
			aria-labelledby={titleId}
			className={styles['root']}
			data-slot='projected-terminal-launch-failure'
			ref={rootRef}
			tabIndex={-1}
		>
			<div className={styles['content']}>
				<h2 className={styles['title']} id={titleId}>
					{intl.formatMessage(
						failure.kind === 'failed'
							? projectedTerminalMessages.launchFailed
							: projectedTerminalMessages.launchUnavailable,
					)}
				</h2>
				{reason === null ? null : <p className={styles['reason']}>{reason}</p>}
				{detail}
				<div className={styles['actions']}>
					{onCreateChildTerminal === null ? (
						<Button data-slot='projected-terminal-launch-new-tab' onClick={onCreateTab}>
							{intl.formatMessage(projectedTerminalMessages.newTab)}
						</Button>
					) : (
						<Button
							data-slot='projected-terminal-launch-new-child-terminal'
							onClick={onCreateChildTerminal}
						>
							{intl.formatMessage(projectedTerminalMessages.newChildTerminal)}
						</Button>
					)}
					{onClose === null ? null : (
						<Button data-slot='projected-terminal-launch-close' onClick={onClose} variant='outline'>
							{intl.formatMessage(projectedTerminalMessages.launchClose)}
						</Button>
					)}
				</div>
			</div>
		</section>
	);
}

/** What the heading of a terminal that had ended before the restart names; a Windows status reads
 * as the signed code it stands for, as the TUI shows it. */
function endValues(end: ProjectedTerminalEndBeforeRestart): Record<string, string> {
	let code = '';
	if (end.kind === 'exited') {
		code = String(end.code > 0x7fff_ffff ? end.code - 0x1_0000_0000 : end.code);
	}
	return {
		code,
		kind: end.kind,
		signal: end.kind === 'signaled' ? String(end.signal) : '',
	};
}
