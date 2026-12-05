import type { IntlShape } from '@orchbee/i18n';

import type { DemoLine } from '../../screen';
import type { DemoAgentLabel, DemoProgramFactory } from '../../terminal';

/** What a shell prints: a row as it is, or one drawn in the page's language whenever it shows. */
export type DemoShellOutput = DemoLine | ((intl: IntlShape) => DemoLine);

/** A folder the shell can stand in, with the repository it belongs to. */
export interface DemoShellPlace {
	/** As the prompt shows it, with the home folder as `~`. */
	readonly display: string;
	readonly path: string;
	readonly repository: DemoRepository | null;
}

interface DemoCommit {
	readonly hash: string;
	/** The branch names `git log` shows beside the commit, such as `HEAD -> main`. */
	readonly refs: string | null;
	readonly subject: string;
}

export interface DemoRepository {
	readonly ahead: number;
	readonly branch: string;
	readonly changes: readonly {
		readonly path: string;
		readonly state: 'added' | 'modified';
	}[];
	readonly diff: readonly string[];
	readonly log: readonly DemoCommit[];
}

export type DemoAgentListingState = 'blocked' | 'done' | 'idle' | 'working';

/** One Agent as `orchbee agent list` lists it. */
export interface DemoAgentListing {
	readonly agent: DemoAgentLabel;
	readonly directory: string;
	readonly handle: string;
	readonly name: string;
	readonly state: DemoAgentListingState;
}

/** Where `orchbee agent start` runs the Agent, relative to its reference Panel. */
export type DemoAgentStartPlace = 'child' | 'here' | 'new-tab' | 'split-down' | 'split-right';

export interface DemoAgentStartRequest {
	/** Whether the Client then shows the new terminal; the CLI keeps the current selection by default. */
	readonly focus: boolean;
	readonly label: DemoAgentLabel;
	/** The handle of the reference Panel; the Panel the command runs in when null. */
	readonly panel: string | null;
	readonly place: DemoAgentStartPlace;
	/** The prompt the Agent's own arguments give it, if any. */
	readonly prompt: string | null;
}

export type DemoAgentStartOutcome =
	/** `--here` found the reference Panel's shell running something. */
	| { readonly kind: 'busy'; readonly panel: string }
	/** No Panel to start beside: the command runs outside the Session and named none. */
	| { readonly kind: 'no-panel' }
	| { readonly kind: 'no-room' }
	/** `--here` named the Panel whose shell runs the command itself. */
	| { readonly kind: 'own-panel' }
	| {
			readonly kind: 'started';
			readonly panel: string;
			readonly presentationId: string;
			readonly terminal: string | null;
	  };

export type DemoAgentPromptOutcome =
	| { readonly kind: 'missing' }
	| { readonly kind: 'sent'; readonly panel: string };

/**
 * What a demo shell reaches beyond itself: the files of its Workspace, and the simulated Session's
 * Agents, as the real `orchbee` command reaches the Server.
 */
export interface DemoShellEnvironment {
	/** The program that runs `label`'s CLI in this terminal at `place`, below what the shell showed. */
	agentProgram(
		label: DemoAgentLabel,
		preamble: readonly DemoLine[],
		place: DemoShellPlace,
	): DemoProgramFactory;
	/**
	 * The state of the Agent in the Panel or terminal `handle` names, with how many times it changed;
	 * null where none runs.
	 */
	agentState(
		handle: string,
	): { readonly sequence: number; readonly state: DemoAgentListingState } | null;
	listAgents(): readonly DemoAgentListing[];
	/** The entries of a folder, folders first, or null where there is none. */
	listDirectory(
		path: string,
	): readonly { readonly directory: boolean; readonly name: string }[] | null;
	/** Sends `text` to the Agent in the Panel or terminal `handle` names. */
	promptAgent(handle: string, text: string): DemoAgentPromptOutcome;
	/** The last `lines` rows the Agent in `handle` shows, as plain text; null where none runs. */
	readAgent(handle: string, lines: number): readonly string[] | null;
	readFile(path: string): string | null;
	/** The folder `target` names from `from`, or null where there is none. */
	resolveDirectory(from: DemoShellPlace, target: string): DemoShellPlace | null;
	startAgent(request: DemoAgentStartRequest): DemoAgentStartOutcome;
	/** The terminal interface that a bare `orchbee` opens here; null inside the Session's own Panels. */
	terminalInterface(): DemoProgramFactory | null;
}
