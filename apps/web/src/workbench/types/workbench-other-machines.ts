import type { MachineColor } from '../../machine-color';

/** The machine a row or title names after `@`. */
export interface WorkbenchMachineMark {
	/** Null for this computer, whose mark takes the color of the title it follows. */
	readonly color: MachineColor | null;
	readonly name: string;
}

/**
 * Where remote nodes run, the `@machine` mark each level of the Session on screen writes after its
 * title, by identity. A level is absent where it writes none.
 */
export interface WorkbenchMachineMarks {
	/** Every Workspace's machine once a machine is saved, by Workspace ID. */
	readonly workspaces: Readonly<Record<string, WorkbenchMachineMark>>;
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
}

/** One other machine's Workspaces, which the sidebar lists beside the Session on screen. */
export interface WorkbenchOtherMachineWorkspaces {
	/** Whether its rows come before the Session on screen's in each group: this computer first, then saved order. */
	readonly leading: boolean;
	readonly machine: string;
	/** Null for this computer, whose rows carry no mark. */
	readonly mark: WorkbenchMachineMark | null;
	readonly projects: readonly { readonly id: string; readonly name: string }[];
	readonly workspaces: readonly {
		readonly id: string;
		readonly name: string;
		readonly projectId: string | null;
	}[];
	/** The state word of a machine that is not connected, whose rows are those it listed when last read; null while connected. */
	readonly word: string | null;
}

/** What stands over the terminals while a chosen machine is not connected, worded by the host. */
interface WorkbenchMachineCard {
	/** The state's action, which chooses the machine again, or null when it has none. */
	readonly action: string | null;
	readonly lines: readonly string[];
	readonly notNow: string;
	readonly title: string;
}

/** One row of Change machine's list. */
export interface WorkbenchMachineChangeRow {
	readonly address: string | null;
	/** The Workspace runs there now; choosing it changes nothing. */
	readonly current: boolean;
	/** It cannot take a Workspace now. */
	readonly disabled: boolean;
	/** `local` for this computer, otherwise the saved machine. */
	readonly machine: string;
	readonly name: string;
	/** What it has free, or its state word. */
	readonly trailing: string;
}

/** Change machine in a Workspace's menu: its words and where the Workspace can run, worded by the host. */
interface WorkbenchMachineChange {
	readonly labels: {
		readonly find: string;
		readonly heading: string;
		readonly manage: string;
		readonly noMatch: string;
		readonly note: string;
		readonly title: string;
	};
	/** A move runs, so the list offers no machine. */
	readonly moving: boolean;
	/** In the order the host lists them; the sidebar keeps the order taken when the list opens. */
	readonly rows: readonly WorkbenchMachineChangeRow[];
}

/**
 * Where each level of the Session on screen runs, by identity: `local` for this computer, otherwise
 * a saved machine. A Workspace runs where its primary Directory is; a Tab and a terminal where they
 * were placed, else where their Workspace runs.
 */
export interface WorkbenchMachineLevels {
	/** How many of the Session's terminals run on each machine, by machine. */
	readonly counts: Readonly<Record<string, number>>;
	/** By Tab ID. */
	readonly tabs: Readonly<Record<string, string>>;
	/** By Presentation ID; a Panel runs where its main terminal does. */
	readonly terminals: Readonly<Record<string, string>>;
	/** By Workspace ID. */
	readonly workspaces: Readonly<Record<string, string>>;
}

/** One row of every level's Change machine list where remote nodes run. */
export interface WorkbenchMachinePlacementRow {
	readonly address: string | null;
	/** Whether `trailing` is what the machine has free, which the Session's terminals there follow. */
	readonly counted: boolean;
	/** `local` for this computer, otherwise the saved machine. */
	readonly machine: string;
	readonly name: string;
	/** What it has free, or its state word while it is not connected. */
	readonly trailing: string;
}

/**
 * Where remote nodes run and a machine is saved, Change machine at every level: its words, where
 * each level runs now, and every machine a level can choose, in the order the host lists them.
 */
export interface WorkbenchMachinePlacement {
	readonly labels: {
		readonly find: string;
		readonly manage: string;
		/** A Workspace's or a Tab's heading: where its new terminals open. */
		readonly newTerminals: string;
		readonly noMatch: string;
		readonly note: string;
		/** A terminal's heading: where it runs. */
		readonly runsOn: string;
		readonly title: string;
		/** Why a Workspace in a linked worktree keeps its machine. */
		readonly worktree: string;
	};
	readonly levels: WorkbenchMachineLevels;
	readonly rows: readonly WorkbenchMachinePlacementRow[];
}

export interface WorkbenchOtherMachinesSnapshot {
	readonly card: WorkbenchMachineCard | null;
	/** Null where the host offers no Change machine. */
	readonly change: WorkbenchMachineChange | null;
	readonly machines: readonly WorkbenchOtherMachineWorkspaces[];
	/** Each level's mark where remote nodes run; null elsewhere. */
	readonly marks: WorkbenchMachineMarks | null;
	/** The mark of the machine on screen, null while this computer's Session shows. */
	readonly onScreen: WorkbenchMachineMark | null;
	/** Every level's Change machine where remote nodes run and a machine is saved; null elsewhere. */
	readonly placement: WorkbenchMachinePlacement | null;
}

/**
 * The Workspaces of the machines whose Sessions are not on screen, where a window holds more than
 * one Session. Choosing one shows it once its machine's surface can; until then the card stands
 * over the terminals.
 */
export interface WorkbenchOtherMachines {
	/** The card's action. */
	act(): void;
	/** The card's Not now: the choice is given up and the terminals beneath stay. */
	dismiss(): void;
	getSnapshot(): WorkbenchOtherMachinesSnapshot;
	/** Change machine: moves a Workspace of the Session on screen to `machine`. */
	move(workspaceId: string, workspaceName: string, machine: string): void;
	open(machine: string, workspaceId: string): void;
	subscribe(listener: () => void): () => void;
	/** Whether a Change machine list is open, which alone reads what the machines have free. */
	watchCapacity(watching: boolean): void;
}
