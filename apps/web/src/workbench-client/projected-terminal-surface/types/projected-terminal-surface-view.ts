import type { RefObject } from 'react';
import type { ProjectedTerminalConnectionState } from '../components/projected-terminal-connection-status/ProjectedTerminalConnectionStatus';
import type {
	ProjectedTerminalEndBeforeRestart,
	ProjectedTerminalFailedDirectory,
} from '../contexts/projected-terminal-surface-capability';
import type { ProjectedTerminalQuotaResumeView } from '../hooks/useProjectedTerminalQuotaResume';
import type { ProjectedPasteReview } from '@orchbee/terminal';
import type { ProjectedTerminalControlPresentation } from '../../projected-terminal-actions';
import type {
	MobileTerminalInputState,
	MobileTerminalKey,
	MobileTerminalModifier,
	ProjectedTerminalOutcome,
} from '../../projected-terminal-renderer';

/**
 * A terminal shown without one: its creation failed, a restore held it because its saved directory
 * was unavailable or because it had ended before the restart, or nothing launched it.
 */
export type ProjectedTerminalLaunchFailureView =
	| {
			/** The folder it was to start in, when what its machine found there kept it from starting. */
			readonly directory: ProjectedTerminalFailedDirectory | null;
			readonly executable: string | null;
			readonly kind: 'failed';
	  }
	| { readonly directory: string; readonly kind: 'directory-unavailable' }
	| {
			readonly directory: string | null;
			readonly end: ProjectedTerminalEndBeforeRestart;
			readonly kind: 'ended-before-restart';
	  }
	| { readonly kind: 'unavailable' };

export interface ProjectedTerminalSurfaceView {
	/** Why the terminal shows no live attachment, absent while it has one. */
	readonly connectionStatus: ProjectedTerminalConnectionState | null;
	readonly controlPresentation: ProjectedTerminalControlPresentation;
	readonly launchFailure: ProjectedTerminalLaunchFailureView | null;
	readonly launchFailureRoot: RefObject<HTMLElement | null>;
	/** The pane shows only the part of a larger terminal around its cursor. */
	readonly liveCropped: boolean;
	/** Whether the host offers the mobile input bar, which a coarse non-hover pointer shows. */
	readonly mobileInputBar: boolean;
	readonly mobileInputState: MobileTerminalInputState;
	readonly pasteReview: ProjectedPasteReview | null;
	readonly projectionState: 'failed' | 'inactive' | 'recovering' | 'requested';
	/** The usage-limit notice the terminal's Agent stopped at, while its line shows. */
	readonly quotaResume: ProjectedTerminalQuotaResumeView | null;
	readonly root: RefObject<HTMLDivElement | null>;
	/** How the shown terminal ended, absent while it runs. */
	readonly terminalOutcome: ProjectedTerminalOutcome | null;
	approvePaste(): void;
	cancelPaste(): void;
	/** Gives the terminal the focus that a control over it had when it left. */
	takeFocusBack(): void;
	/** Closes the terminal this surface shows; null where it cannot be closed from here. */
	readonly closeTerminal: (() => void) | null;
	/**
	 * Starts another child terminal in a child terminal's Panel; null for a main terminal and where
	 * the Panel starts none here.
	 */
	readonly createChildTerminal: (() => void) | null;
	createTab(): void;
	/** Starts a held restore's terminal; null where this surface cannot. */
	readonly restoreTerminal: ((directory: 'home' | 'saved') => Promise<void>) | null;
	/** Whether this window's last start of the held terminal in its saved folder found it gone. */
	readonly restoreFolderGone: boolean;
	sendMobileKey(key: MobileTerminalKey): boolean;
	takeControl(): void;
	toggleMobileKeyboard(): boolean;
	toggleMobileModifier(modifier: MobileTerminalModifier): void;
}
