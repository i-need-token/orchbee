import type { DemoAgentLabel, DemoProgramFactory } from '../../terminal';
import type { DemoShellEnvironment, DemoShellOutput, DemoShellPlace } from './shell-environment';

/** What one command of the demo shell reaches while it runs. */
export interface DemoShellIo {
	readonly args: readonly string[];
	/** The terminal's width when the command started, which column layouts follow. */
	readonly columns: number;
	readonly environment: DemoShellEnvironment;
	readonly place: DemoShellPlace;
	changeDirectory(place: DemoShellPlace): void;
	clear(): void;
	/** Runs a full-screen program in this terminal, in the foreground, until it exits. */
	launch(program: DemoProgramFactory): void;
	/** Runs an Agent CLI in this terminal, in the foreground, as typing its name does. */
	launchAgent(label: DemoAgentLabel): void;
	/** Milliseconds of the Session's time, which a command measures its own run by. */
	now(): number;
	print(...lines: readonly DemoShellOutput[]): void;
	/** Lets time pass in a running command; never settles once the person interrupted it. */
	wait(milliseconds: number): Promise<void>;
}

/**
 * One command of the demo shell. Its result is its exit status; a command that keeps running, such
 * as a test run or a dev server, gives a promise of it.
 */
export type DemoShellCommand = (io: DemoShellIo) => number | Promise<number>;
