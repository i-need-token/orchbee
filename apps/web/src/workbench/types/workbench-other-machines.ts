import type { MachineColor } from '../../machine-color';

/** The machine a row or title names after `@`. */
export interface WorkbenchMachineMark {
	/**
	 * Null for this computer and a machine no longer saved, whose mark takes the color of the title
	 * it follows.
	 */
	readonly color: MachineColor | null;
	readonly name: string;
}

/** The machine of a Workspace on another machine than this computer, as its row names it. */
export interface WorkbenchWorkspaceMachineMark extends WorkbenchMachineMark {
	/**
	 * Whether that machine is disconnected: saved in any state but online or making its first
	 * connection, or no longer saved. False while that is unknown.
	 */
	readonly disconnected: boolean;
	/**
	 * Whether it is disconnected because an Orchbee running as administrator on this computer keeps
	 * the machine connections, which nothing but closing that Orchbee changes.
	 */
	readonly blocked: boolean;
}

/**
 * Where remote nodes run, the `@machine` mark each level of the Session on screen writes after its
 * title, by identity. A level is absent where it writes none.
 */
export interface WorkbenchMachineMarks {
	/** A Workspace's machine where it is another than this computer, by Workspace ID. */
	readonly workspaces: Readonly<Record<string, WorkbenchWorkspaceMachineMark>>;
	/** A Tab's machine where it differs from its Workspace's, by Tab ID. */
	readonly tabs: Readonly<Record<string, WorkbenchMachineMark>>;
	/**
	 * A terminal's machine among its Panel's, by Presentation ID: a main terminal's where it differs
	 * from its Tab's, a child terminal's where it differs from its main terminal's.
	 */
	readonly terminals: Readonly<Record<string, WorkbenchMachineMark>>;
	/** The machine of a terminal its Panel shows where it differs from its Tab's, by Presentation ID. */
	readonly shown: Readonly<Record<string, WorkbenchMachineMark>>;
	/**
	 * An Agent row's machine, by Presentation ID: a main terminal's where it differs from its
	 * Workspace's, a child terminal's where it differs from its main terminal's.
	 */
	readonly agents: Readonly<Record<string, WorkbenchMachineMark>>;
	/**
	 * Each machine's mark, by its identity: `local` names this computer, a saved machine by its name and
	 * color; one no longer saved is absent. What a level that runs nowhere in the Session names, as the
	 * window's Peek does.
	 */
	readonly machines: Readonly<Record<string, WorkbenchMachineMark>>;
	/**
	 * A web page's machine, by its content ID, unless both the page and its Workspace are on this
	 * computer: elsewhere `localhost` would read as this computer, and among a remote Workspace's
	 * contents as that machine.
	 */
	readonly pages: Readonly<Record<string, WorkbenchMachineMark>>;
}

/**
 * Where each level of the Session on screen runs, by identity: `local` for this computer, otherwise
 * a machine's ID, saved or no longer saved. A Workspace runs where its primary Directory is; a Tab
 * and a terminal where they were placed, else where their Workspace runs.
 */
export interface WorkbenchMachineLevels {
	/** How many of the Session's terminals run on each machine, by machine. */
	readonly counts: Readonly<Record<string, number>>;
	/** A web page's machine, by its content ID. */
	readonly pages: Readonly<Record<string, string>>;
	/** By Tab ID. */
	readonly tabs: Readonly<Record<string, string>>;
	/** By Presentation ID; a Panel runs where its main terminal does. */
	readonly terminals: Readonly<Record<string, string>>;
	/** By Workspace ID. */
	readonly workspaces: Readonly<Record<string, string>>;
}

/** What a machine's row of Change machine says after its name. */
export type WorkbenchMachineRowEnd =
	| {
			/** Free CPU, memory and disk in that order, each `—` until it is read; a low one is flagged. */
			readonly figures: readonly { readonly low: boolean; readonly text: string }[];
			readonly kind: 'figures';
			/** The same facts in a sentence, for assistive technology. */
			readonly long: string;
	  }
	| { readonly kind: 'state'; readonly word: string };

/** One row of every level's Change machine list where remote nodes run. */
export interface WorkbenchMachinePlacementRow {
	readonly address: string | null;
	/**
	 * While the machine can take a terminal, what it has free, which the Session's terminals there
	 * follow; otherwise its state word.
	 */
	readonly end: WorkbenchMachineRowEnd;
	/** `local` for this computer, otherwise the saved machine. */
	readonly machine: string;
	readonly name: string;
}

/**
 * Where remote nodes run, and a machine is saved or a level runs on one no longer saved, Change
 * machine at every level: its words, where each level runs now, and every machine a level can
 * choose, in the order the host lists them.
 */
export interface WorkbenchMachinePlacement {
	readonly labels: {
		/** The names of the columns each row ends with: free CPU, memory, disk and terminals. */
		readonly cpu: string;
		readonly disk: string;
		readonly find: string;
		readonly manage: string;
		readonly memory: string;
		/** A Workspace's or a Tab's heading: where its new terminals open. */
		readonly newTerminals: string;
		readonly noMatch: string;
		/** A terminal's heading: where it runs. */
		readonly runsOn: string;
		readonly terminals: string;
		readonly title: string;
		/** Why a Workspace in a linked worktree keeps its machine. */
		readonly worktree: string;
	};
	readonly levels: WorkbenchMachineLevels;
	readonly rows: readonly WorkbenchMachinePlacementRow[];
}

export interface WorkbenchOtherMachinesSnapshot {
	/** Each level's mark; null until the saved machines are read. */
	readonly marks: WorkbenchMachineMarks | null;
	/**
	 * Every level's Change machine once a machine is saved, and while a level runs on a machine no
	 * longer saved; null otherwise.
	 */
	readonly placement: WorkbenchMachinePlacement | null;
	/**
	 * The Workspaces whose machine was deleted, by Workspace ID: each runs on a machine the saved
	 * machines no longer hold. Empty until they are read, and while they cannot be.
	 */
	readonly workspacesOnDeletedMachines: readonly string[];
}

/**
 * What brings a machine's connection back, as its button in Settings › Machines does: connecting it,
 * which may ask the person to log in; putting this computer's Orchbee there, where it has none or an
 * older one; or opening About to update this computer's older one.
 */
export type WorkbenchMachineAct = 'connect' | 'install' | 'update' | 'update-this-computer';

/**
 * How a machine stands for what needs its connection, as its page in Settings › Machines says it:
 * `away` while it is neither connected nor being connected, and `deleted` once it is no longer saved.
 */
export type WorkbenchMachineConnection =
	| {
			/**
			 * What its button there does about it, all but `connect` in that button's words; null where that
			 * button would only stop Orchbee from connecting to it.
			 */
			readonly action:
				| { readonly act: 'connect' }
				| { readonly act: Exclude<WorkbenchMachineAct, 'connect'>; readonly label: string }
				| null;
			readonly kind: 'away';
			/** Why, in the window's language; null where there is no more to say. */
			readonly reason: string | null;
	  }
	| { readonly kind: 'connected' | 'connecting' | 'deleted' };

/** The saved machines' connections, as Settings › Machines shows and makes them. */
export interface WorkbenchMachineConnections {
	/**
	 * Does for a machine what the button the person pressed said; nothing once its button in Settings ›
	 * Machines does anything else, so that a press never asks for more than the person read.
	 */
	act(machine: string, act: WorkbenchMachineAct): void;
	/** How a machine stands; null until the saved machines are read, and while they cannot be. */
	read(machine: string): WorkbenchMachineConnection | null;
	subscribe(listener: () => void): () => void;
}

/**
 * The saved machines the Session on screen runs terminals on, where remote nodes run: the mark each
 * level writes after its title, every level's Change machine, and the machines' connections.
 */
export interface WorkbenchOtherMachines {
	/** The machines' connections, which change more often than what the snapshot holds. */
	readonly connections: WorkbenchMachineConnections;
	getSnapshot(): WorkbenchOtherMachinesSnapshot;
	subscribe(listener: () => void): () => void;
	/** Whether a Change machine list is open, which alone reads what the machines have free. */
	watchCapacity(watching: boolean): void;
}
