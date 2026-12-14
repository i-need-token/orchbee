import type { IntlShape } from '@orchbee/i18n';

import type { DemoMachine } from '../../demo-machines';
import type { DemoLine } from '../../screen';
import type { DemoAgentLabel, DemoProgramFactory } from '../../terminal';

/** What a shell prints: a row as it is, or one drawn in the page's language whenever it shows. */
export type DemoShellOutput = DemoLine | ((intl: IntlShape) => DemoLine);

/** A folder the shell can stand in, with the repository it belongs to. */
export interface DemoShellPlace {
	/** As the prompt shows it, with the home folder as `~`. */
	readonly display: string;
	readonly machine?: DemoMachine | undefined;
	readonly path: string;
	readonly repository: DemoRepository | null;
}

/** The repository a folder belongs to, whose branch the prompt names. */
export interface DemoRepository {
	readonly branch: string;
}

type DemoAgentListingState = 'blocked' | 'done' | 'idle' | 'working';

/** One Agent as `orchbee agent list` lists it. */
export interface DemoAgentListing {
	readonly agent: DemoAgentLabel;
	/** The absolute directory its terminal reports. */
	readonly directory: string;
	/** The handle of the Panel it runs in, which the list shows for a child terminal's Agent too. */
	readonly handle: string;
	readonly state: DemoAgentListingState;
	/** The handle `agent read` takes for its own terminal: its Panel's, or its child terminal's. */
	readonly target: string;
}

/** Every Agent of the Session, in Sidebar order, with what a cursor into the list records. */
export interface DemoAgentList {
	readonly agents: readonly DemoAgentListing[];
	/** The Session's identity and the revisions the list was read at. */
	readonly basis: {
		readonly reports: string;
		readonly session: string;
		readonly workbench: string;
	};
}

/** What `orchbee agent read` found at a handle. */
export type DemoAgentRead =
	| { readonly kind: 'no-agent' }
	/** The handle names no Panel or terminal of the Session. */
	| { readonly kind: 'no-target' }
	| { readonly kind: 'read'; readonly lines: readonly string[] };

/** Where `orchbee agent start` runs the Agent, relative to its reference Panel. */
type DemoAgentStartPlace = 'child' | 'here' | 'new-tab' | 'split-down' | 'split-right';

export interface DemoAgentStartRequest {
	/** Whether the Client then shows the new terminal; the CLI keeps the current selection by default. */
	readonly focus: boolean;
	/** What the CLI starts with after its command, as `--` passes them on. */
	readonly arguments: readonly string[];
	readonly label: DemoAgentLabel;
	/** The handle of the reference Panel; the Panel the command runs in when null. */
	readonly panel: string | null;
	readonly place: DemoAgentStartPlace;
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

/**
 * What a demo shell reaches beyond itself: the simulated Session's Agents, as the real `orchbee`
 * command reaches the Server, and the programs it runs in its terminal.
 */
export interface DemoShellEnvironment {
	/** The program that runs `label`'s CLI in this terminal at `place`, below what the shell showed. */
	agentProgram(
		label: DemoAgentLabel,
		preamble: readonly DemoLine[],
		place: DemoShellPlace,
	): DemoProgramFactory;
	listAgents(): DemoAgentList;
	/**
	 * The last `lines` rows the Agent in `handle` shows, as plain text, ending above its input area
	 * where Orchbee finds one.
	 */
	readAgent(handle: string, lines: number): DemoAgentRead;
	/** The visible output of a Panel, including ordinary shells without an Agent. */
	readPanel(handle: string, lines: number): readonly string[] | null;
	/** The terminal interface that a bare `orchbee` opens here; null inside the Session's own Panels. */
	terminalInterface(): DemoProgramFactory | null;
}
