import type { WorkbenchAgentSource } from '../../../workbench';
import type {
	ProjectedTerminalHistoryPosition,
	ProjectedTerminalMetadata,
	ProjectedTerminalPresentationSnapshot,
	TerminalInteractionConfigurationSource,
} from '@orchbee/terminal';
import { createContext } from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { ApplicationLocaleSource } from '../../../application-locale';
import type {
	ProjectedTerminalShortcutBindingSource,
	ProjectedTerminalShortcutPlatform,
} from '../../projected-terminal-actions';
import type { TerminalPresentationConfigurationSource } from '../../../terminal-presentation';
import type { ProjectedTerminalPlatformEffects } from '../../projected-terminal-platform-effects';
import type { ProjectedTerminalPasteRoute } from '../../projected-terminal-renderer';
import type { TerminalProjectionClient } from '../../terminal-projection';
import type { TerminalCompletionReminderObserver } from '../../../terminal-feedback-settings';
import type { TerminalInputConfigurationSource } from '../../../terminal-input-configuration';

/** The folder a failed terminal was to start in, what its machine found there, and that machine. */
export interface ProjectedTerminalFailedDirectory {
	readonly cause: 'directory-inaccessible' | 'directory-missing' | 'not-a-directory';
	/**
	 * This computer, a saved machine by the name the machines list shows, or a machine no longer
	 * saved under any name.
	 */
	readonly machine:
		| { readonly kind: 'local' }
		| { readonly kind: 'named'; readonly label: string }
		| { readonly kind: 'unnamed' };
	readonly path: string;
}

/** How a terminal a restore holds had ended before the restart, as its machine settled it. */
export type ProjectedTerminalEndBeforeRestart =
	| { readonly code: number; readonly kind: 'exited' }
	| { readonly kind: 'signaled'; readonly signal: number }
	| { readonly kind: 'unknown' }
	| { readonly kind: 'failed' };

/**
 * Why a terminal shows no running terminal, as the Server recorded it: its launch failed, or a
 * restore held it because its saved directory was unavailable or because it had ended before the
 * restart.
 */
type ProjectedTerminalLaunchFailure =
	| {
			/** The folder it was to start in, when what its machine found there kept it from starting. */
			readonly directory: ProjectedTerminalFailedDirectory | null;
			/** The program that could not start, when the launch named one. */
			readonly executable: string | null;
			readonly kind: 'failed';
	  }
	| {
			/** A retained Agent conversation waits to resume in that directory. */
			readonly agentResume: boolean;
			readonly directory: string;
			readonly kind: 'directory-unavailable';
	  }
	| {
			/** The folder Reopen starts it in; null for the home folder. */
			readonly directory: string | null;
			readonly end: ProjectedTerminalEndBeforeRestart;
			readonly kind: 'ended-before-restart';
	  };

/**
 * Whether the Session's terminals are served, the Server is replacing a lost Worker, or that keeps
 * failing, as its `workbench.terminal-runtime` State stream says.
 */
export type ProjectedTerminalRuntimeState = 'given-up' | 'reconnecting' | 'serving';

/**
 * Why the remote node of the machine a terminal runs on serves none of the Session's terminals: the
 * Server is `reconnecting` to it, a person `disconnected` the machine, the Server `given-up`,
 * Orchbee is `updating` there, the machine `needs-update` that nothing installs there by itself, its
 * Orchbee is newer, so this computer `local-needs-update`, another local Session of an older
 * version keeps this computer's machine connections, `held-by-session`, or an Orchbee running as
 * administrator on this computer keeps them, `hub-elevated`.
 */
export type ProjectedTerminalMachineState =
	| 'disconnected'
	| 'given-up'
	| 'held-by-session'
	| 'hub-elevated'
	| 'local-needs-update'
	| 'needs-update'
	| 'reconnecting'
	| 'updating';

/**
 * The other local Session that keeps this computer's machine connections while a terminal's machine
 * is `held-by-session`: the version it runs, and its name where the hub can name it.
 */
export interface ProjectedTerminalHolder {
	readonly session: string | null;
	readonly version: string;
}

/** One Session the switcher lists: its name, and its display name or null without one. */
interface ProjectedTerminalListedSession {
	readonly label: string | null;
	readonly name: string;
}

/**
 * The Session switcher as a terminal's status row reaches it: the Sessions it lists, null before the
 * first reading, the same array until they change; and `switchTo`, which shows that Session in this
 * window and so moves an older one onto this window's version.
 */
interface ProjectedTerminalSessionSwitch {
	getSnapshot(): readonly ProjectedTerminalListedSession[] | null;
	subscribe(listener: () => void): () => void;
	switchTo(session: string): void;
}

/**
 * What a terminal's status row offers while its machine or this computer needs an update: `update`
 * asks for this computer's Orchbee on the machine a terminal runs on, as that machine's Update in
 * Settings › Machines does, and `updateThisComputer` opens About, which checks for this computer's
 * update unless one already waits there.
 */
interface ProjectedTerminalMachineUpdates {
	update(presentationId: TerminalPresentationId): void;
	updateThisComputer(): void;
}

/**
 * How a machine stopped a terminal for good: its ID, and whether its person `reclaimed` the
 * terminals there or a person `removed` it from the Session.
 */
export interface ProjectedTerminalStop {
	readonly machine: string;
	readonly reason: 'reclaimed' | 'removed';
}

interface ProjectedTerminalRuntimeSource {
	getSnapshot(): ProjectedTerminalRuntimeState;
	/** The state of the machine a terminal runs on, or null while its node serves or it runs here. */
	getMachineSnapshot(presentationId: TerminalPresentationId): ProjectedTerminalMachineState | null;
	/**
	 * The Session that keeps the machine connections while a terminal's machine is
	 * `held-by-session`, or null. The same object answers until the holder changes.
	 */
	getHolderSnapshot(presentationId: TerminalPresentationId): ProjectedTerminalHolder | null;
	/**
	 * How a machine stopped a terminal for good, as a reclaim there or its removal stops it, or null
	 * while none did. The same object answers until the stop changes.
	 */
	getStopSnapshot(presentationId: TerminalPresentationId): ProjectedTerminalStop | null;
	/** The name a machine is saved under, or null where this window knows none. */
	getMachineLabel(machine: string): string | null;
	subscribe(listener: () => void): () => void;
}

/** Whether an Agent that stopped at its usage limit goes on by itself once the limit has reset. */
export interface ProjectedTerminalQuotaResume {
	/** When it goes on, in Unix milliseconds. */
	readonly resumesAt: number;
	/** The prompt that is sent; null where the text in the Agent's input box is, as it stands. */
	readonly sends: string | null;
	/**
	 * `offered` waits for a person's word, `waiting` goes on at that time, and `held` is due and lets
	 * the person at the terminal finish. The others were given up: `in-use` since somebody used the
	 * terminal, `failed` for any other reason.
	 */
	readonly state: 'failed' | 'held' | 'in-use' | 'offered' | 'waiting';
}

interface ProjectedTerminalQuotaResumeSource {
	/** The same object answers until it changes. */
	getSnapshot(presentationId: TerminalPresentationId): ProjectedTerminalQuotaResume | null;
	subscribe(listener: () => void): () => void;
	/** A person's word about the limit that shows now; resolves false where it was not taken. */
	choose(
		presentationId: TerminalPresentationId,
		choice: 'decline' | 'hide' | 'resume',
	): Promise<boolean>;
}

export interface ProjectedTerminalSurfaceCapability {
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	readonly applicationLocaleSource?: ApplicationLocaleSource | undefined;
	readonly documentElement: Pick<HTMLElement, 'dir' | 'lang'>;
	/**
	 * What a terminal's focused look follows: the document's focus, when absent, or, for a host
	 * whose window shows as focused though the page never takes the keyboard, the terminal the
	 * Workbench would focus.
	 */
	readonly focusPresentation?: 'document' | 'workbench' | undefined;
	/** The updates a terminal's status row offers; a window without it offers none. */
	readonly machineUpdates?: ProjectedTerminalMachineUpdates | undefined;
	/** The Session switcher a terminal's status row offers; a window without one offers no switch. */
	readonly sessionSwitch?: ProjectedTerminalSessionSwitch | undefined;
	readonly preferredLocales: readonly string[];
	readonly platformEffects: ProjectedTerminalPlatformEffects;
	readonly projectionClient: Pick<TerminalProjectionClient, 'open'>;
	/**
	 * The recorded failure of a terminal whose creation failed or whose restore was held, or null when
	 * nothing launched it. A Client without this record reports every failed creation without its
	 * reason.
	 */
	readonly readTerminalLaunchFailure?:
		| ((presentationId: TerminalPresentationId) => ProjectedTerminalLaunchFailure | null)
		| undefined;
	/**
	 * What a paste into a terminal does beyond typing its text, read at each paste. Without it an image
	 * alone sends Control+V and files copied in a file manager paste what the clipboard holds besides.
	 */
	readonly readTerminalPasteRoute?:
		| ((presentationId: TerminalPresentationId) => ProjectedTerminalPasteRoute)
		| undefined;
	/** Where the person read each terminal's history when its surface ended; none at the bottom. */
	readonly historyPositions?:
		| Map<TerminalPresentationId, ProjectedTerminalHistoryPosition>
		| undefined;
	readonly presentationSnapshots?:
		| {
				get(
					presentationId: TerminalPresentationId,
				): ProjectedTerminalPresentationSnapshot | undefined;
				set(
					presentationId: TerminalPresentationId,
					snapshot: ProjectedTerminalPresentationSnapshot,
				): boolean;
		  }
		| undefined;
	readonly shortcutBindingSource?: ProjectedTerminalShortcutBindingSource | undefined;
	readonly shortcutPlatform: ProjectedTerminalShortcutPlatform;
	/** Windows: Ctrl+C copies the terminal's selection before it can interrupt the program. */
	readonly ctrlCCopiesSelection?: boolean | undefined;
	readonly terminalCompletionReminderObserver?: TerminalCompletionReminderObserver | undefined;
	readonly presentationConfigurationSource: TerminalPresentationConfigurationSource;
	readonly inputConfigurationSource?: TerminalInputConfigurationSource | undefined;
	readonly interactionConfigurationSource?: TerminalInteractionConfigurationSource | undefined;
	/**
	 * Whether a coarse non-hover pointer shows the mobile input bar under each terminal. Absent or
	 * true shows it; false leaves it out where no one types into the terminals.
	 */
	readonly mobileInputBar?: boolean | undefined;
	/** Opens the Quit All confirmation; absent where this Client offers no Quit All. */
	readonly quitAll?: (() => void) | undefined;
	/** What becomes of Agents at their usage limits; absent where the Server does not tell. */
	readonly quotaResumes?: ProjectedTerminalQuotaResumeSource | undefined;
	/**
	 * The Session's terminal-runtime state, where its Server publishes one. Without it, every terminal
	 * keeps its own recovery and Retry.
	 */
	readonly terminalRuntimeSource?: ProjectedTerminalRuntimeSource | undefined;
	observeTerminalMetadata(
		presentationId: TerminalPresentationId,
		metadata: Pick<ProjectedTerminalMetadata, 'currentDirectory' | 'revision' | 'title'>,
	): void;
}

export const ProjectedTerminalSurfaceCapabilityContext =
	createContext<ProjectedTerminalSurfaceCapability | null>(null);
