/** The terminals of a Workspace on the machine it leaves, by name, as the Session tells of them. */
export interface WorkbenchMachineMoveTerminals {
	/**
	 * Those that run nothing or have ended, so they can go along; null where nobody tells, so that each
	 * is asked as its turn comes.
	 */
	readonly idle: readonly string[] | null;
	/** Those that run something and stay. */
	readonly running: readonly string[];
	/** Those the Session could not tell about in time, which stay. */
	readonly unknown: readonly string[];
}

/** What the question before a Workspace goes to another machine is about. */
export interface WorkbenchMachineMoveQuestion {
	/** The name of the machine the Workspace goes to; null for this computer. */
	readonly machineName: string | null;
	/** The web pages that can go along, by name. */
	readonly pages: readonly string[];
	/** What the Session told already, or will tell while the question shows. */
	readonly terminals: WorkbenchMachineMoveTerminals | Promise<WorkbenchMachineMoveTerminals>;
	/** The Workspace's name. */
	readonly workspace: string;
}

/**
 * Asks before a Workspace goes to another machine while something open in it can go along. Settles
 * with whether that goes along, or with null once the person cancels or `signal` aborts, which also
 * closes it. Nothing changes before it settles.
 */
export type WorkbenchMachineMoveRequest = (
	question: WorkbenchMachineMoveQuestion,
	signal: AbortSignal,
) => Promise<boolean | null>;

/** What stayed behind although the person was told that it goes along, by name. */
export interface WorkbenchMachineMoveLeft {
	/** What could not be moved, for `reason`. */
	readonly failed: readonly string[];
	/** The new machine is not connected, the Session is full of terminals, or anything else. */
	readonly reason: 'disconnected' | 'limit' | 'other';
	/** The terminals that started a program after the person was asked. */
	readonly running: readonly string[];
}
