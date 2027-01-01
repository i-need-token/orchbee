import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { TerminalColorTheme } from '@orchbee/terminal';

import type { ApplicationLocaleController } from '../../application-locale';
import type { ClientUpdateProgress } from '../../client-update-progress';
import type { KeyboardShortcutSettingsController } from '../../keyboard-shortcuts';
import type { MachineColor } from '../../machine-color';
import type { MacosTerminalInputSettingsController } from '../../macos-terminal-input-settings';
import type { TerminalDefaultSettingsControl } from '../../terminal-default-settings-control';
import type { TerminalFeedbackSettingsController } from '../../terminal-feedback-settings';
import type { TerminalInteractionSettingsController } from '../../terminal-interaction-settings';
import type { TerminalLaunchProfileControl } from '../../terminal-launch-profile-control';
import type { TerminalSettingsController } from '../../terminal-settings';

/** Opens the host's own dialog for one existing folder and answers what the person chose there. */
export type TerminalSettingsFolderPicker = () => Promise<
	{ readonly kind: 'cancelled' | 'failed' } | { readonly kind: 'selected'; readonly path: string }
>;

/** The Settings page's categories, in navigation order. */
export type TerminalSettingsCategory =
	| 'about'
	| 'agents'
	| 'appearance'
	| 'file-bar'
	| 'general'
	| 'keyboard'
	| 'machines'
	| 'notifications'
	| 'terminal'
	| 'themes'
	| 'worktrees';

/**
 * What Check for updates shows: a run checking, downloading `version` with the whole `percent` that
 * has arrived, or installing, how it ended, a failure by the phase it ended in, and why it cannot
 * run where it cannot.
 */
export type TerminalSettingsUpdateCheckStatus =
	| { readonly kind: 'checking' | 'idle' | 'installing' | 'up-to-date' }
	| { readonly kind: 'downloading'; readonly percent: number; readonly version: string }
	| { readonly kind: 'failed'; readonly phase: 'check' | 'download' | 'install' }
	| {
			readonly kind: 'unavailable';
			readonly reason: 'development' | 'installation' | 'session';
	  };

/** Check for updates, as About reads and runs it. */
interface TerminalSettingsUpdateCheck {
	readonly getSnapshot: () => TerminalSettingsUpdateCheckStatus;
	readonly start: () => void;
	/** About shows the status from now until the returned call. */
	readonly show: () => () => void;
	readonly subscribe: (listener: () => void) => () => void;
}

/** The version, the build, and the update control About shows. */
/**
 * What Update offers: a newer version of this window, ready (`client`) or not downloaded yet
 * (`available`), or, while the Session runs the older `sessionVersion`, a move of the Session onto
 * this window's `version`, running now or waiting for the reason `state` names, which the Session's
 * Server makes by itself once that ends when `movesItself`. With nothing to offer, the terminals
 * left: the Session runs this window's `version`, but the terminals `terminalIds` still run on
 * Orchbee `hostVersion` until the person restarts them.
 */
export type TerminalSettingsUpdateOffer =
	| { readonly kind: 'available' | 'client'; readonly version: string }
	| {
			readonly kind: 'session';
			readonly movesItself: boolean;
			readonly sessionVersion: string;
			readonly state:
				| 'background-programs'
				| 'busy'
				| 'clients'
				| 'host-required'
				| 'other'
				| 'updating';
			readonly version: string;
	  }
	| {
			readonly hostVersion: string;
			readonly kind: 'terminals-left';
			readonly terminalIds: readonly string[];
			readonly version: string;
	  };

export interface TerminalSettingsAbout {
	/** Which build this window is; null where the host does not say. */
	readonly build: 'development' | 'release' | 'test' | null;
	/** Check for updates; absent where the host has no update at all, which About says. */
	readonly check: TerminalSettingsUpdateCheck | undefined;
	/** Opens orchbee.com's install section in the browser when a check fails; absent where no external browser port is wired. */
	readonly downloadInstaller?: (() => void) | undefined;
	/**
	 * The newer version the window can update to now, or the move of an older Session onto this
	 * window's version, which puts Update in Check's place; terminals left on an older Host keep
	 * Check, and {@link terminalsLeft} says them.
	 */
	readonly offer:
		| {
				/**
				 * What the newest version the host knows and those before it changed, as its release
				 * published it; null while the host has none, absent where it never has.
				 */
				readonly getNotes?: (() => string | null) | undefined;
				/** Where that update stands once a person asked for it; absent where the host never says. */
				readonly getProgress?: (() => ClientUpdateProgress | null) | undefined;
				readonly getSnapshot: () => TerminalSettingsUpdateOffer | null;
				readonly subscribe: (listener: () => void) => () => void;
				/**
				 * Calls back each time a switch fails to launch the newer window, saying whether a
				 * confirmed Host replacement had stopped the Session first.
				 */
				readonly subscribeFailed?:
					| ((listener: (sessionStopped: boolean) => void) => () => void)
					| undefined;
				/** Calls back as the install Update asked for runs and ends. */
				readonly subscribeInstall?:
					| ((listener: (state: 'failed' | 'installed' | 'installing') => void) => () => void)
					| undefined;
		  }
		| undefined;
	/** Runs Star on GitHub, as Search does; absent where no external browser port is wired. */
	readonly starRepository?: (() => void) | undefined;
	/**
	 * The terminals left on an older Host as the Workbench says them: its status line's notice and
	 * how many it names, null while none is left, and Show terminals, which opens its list; absent
	 * where no Workbench shows them.
	 */
	readonly terminalsLeft?:
		| {
				readonly getSnapshot: () => { readonly count: number; readonly message: string } | null;
				readonly show: () => void;
				readonly subscribe: (listener: () => void) => () => void;
		  }
		| undefined;
	/** Runs Update, the same Action as the rail's sign. */
	readonly update: () => void;
	/** Increments each time Update refuses synchronously or before launch; About re-shows its notice. */
	readonly updateFailureCount?: number | undefined;
	/**
	 * The version that ran before the update this window told of, so that What's new covers those
	 * skipped between them; null or absent where no update was, or nothing says from which version.
	 */
	readonly updatedFrom?: string | null | undefined;
	/** The version this window runs; null leaves the Version row out. */
	readonly version: string | null;
}

/** About's page of what the version changed, which a landing opens as well as its row. */
export interface SettingsReleaseNotesPage {
	readonly leave: () => void;
	readonly open: () => void;
	readonly shown: boolean;
}

/** What a machine has free: the short form, its three facts, each `—` until it is read, and the sentence. */
interface TerminalSettingsMachineCapacity {
	readonly long: string;
	readonly parts: readonly { readonly low: boolean; readonly text: string }[];
	readonly summary: string;
}

/** A saved machine's color: a preset, the same name in every locale, or `#rrggbb`. */
export type TerminalSettingsMachineColor = MachineColor;

/**
 * What a machine's Status button does. `install` and `update` put this computer's Orchbee there, so
 * only the person's press on that button asks for them. `update-this-computer` opens About and
 * checks for an update of this computer's older Orchbee; the page does it, and no request goes.
 */
type TerminalSettingsMachineAct =
	| 'connect'
	| 'disconnect'
	| 'install'
	| 'log-in'
	| 'retry'
	| 'retry-now'
	| 'update'
	| 'update-this-computer';

/**
 * Whether Orchbee keeps a saved machine on this computer's version, installing it there before this
 * computer moves to it, or asks before it installs anything there.
 */
export type TerminalSettingsMachineUpdates = 'managed' | 'manual';

/** One saved machine as Settings › Machines shows it; every sentence is already in the page's language. */
export interface TerminalSettingsMachine {
	readonly action: { readonly act: TerminalSettingsMachineAct; readonly label: string } | null;
	readonly address: string | null;
	/** The `ssh` options it is reached with, as one line. */
	readonly options?: string | null | undefined;
	readonly capacity: TerminalSettingsMachineCapacity;
	readonly color: TerminalSettingsMachineColor;
	readonly label: string;
	readonly lines: readonly string[];
	readonly machine: string;
	/**
	 * Where the window's Session runs remote nodes: how many of its terminals run on the machine,
	 * which removing it stops, and whether its node serves them now. Absent elsewhere.
	 */
	readonly removal?: { readonly reachable: boolean; readonly terminals: number } | undefined;
	readonly removeDescription: string;
	/** The Session releases the machine for its removal. */
	readonly removing?: boolean | undefined;
	/** `online`, `connecting`, `reconnecting`, `offline`, `disabled`, `needs-login`, `needs-update`, `local-needs-update`, or another word's key. */
	readonly state: string;
	readonly status: string;
	readonly updates: TerminalSettingsMachineUpdates;
	readonly version: string | null;
	readonly word: string;
}

/** How the add stands, as the TUI's Add Machine form shows it; the process keeps it. */
interface TerminalSettingsMachineAdd {
	/** A failed check offers no way on until the address changes. */
	readonly blocked: boolean;
	/** The color of the add, at first the one the fewest saved machines use. */
	readonly color: TerminalSettingsMachineColor;
	/** The SSH config hosts the address can be chosen from: the alias and how it reads. */
	readonly hosts: readonly { readonly host: string; readonly label: string }[];
	/** The address as last submitted; empty before. */
	readonly address: string;
	/** The failed check's lines. */
	readonly lines: readonly string[];
	/** Why the add did not start: about the address, or null for a save that failed. */
	readonly problem: { readonly field: 'address' | null; readonly text: string } | null;
	/** How far a copy or download is, in bytes. */
	readonly progress: { readonly done: number; readonly total: number } | null;
	/** What was read of the typed text once it is more than a plain address, and what is not kept. */
	readonly read: { readonly leftOut: string | null; readonly summary: string } | null;
	/** The checks run: the fields wait, and the add can go on in the background. */
	readonly running: boolean;
	/** The page shows the form. */
	readonly shown: boolean;
	readonly status: { readonly text: string; readonly tone: 'error' | 'pending' } | null;
	/** The primary button: Add, or the failed check's action. */
	readonly submit: string;
}

/** The notice of a command login the hub offers the window, worded as the TUI's notice. */
interface TerminalSettingsMachineOffer {
	/** The person chose Log in here; the login's question follows. */
	readonly accepted: boolean;
	/** What Not now does to the waiting commands; null once none waits. */
	readonly consequence: string | null;
	/** How many commands wait; null once none waits. */
	readonly count: string | null;
	/** Why an accepted login ended before its question; the notice only closes. */
	readonly ended: { readonly text: string; readonly tone: 'error' | 'success' | 'warning' } | null;
	readonly labels: {
		readonly close: string;
		readonly decline: string;
		readonly logIn: string;
		readonly starting: string;
		readonly title: string;
	};
	readonly login: number;
	/** `{name} · {target}`. */
	readonly machine: string;
}

/** One Session of another computer that runs terminals here, worded by the machines process. */
export interface TerminalSettingsLent {
	/** What Reclaim stops, said in place of the numbers before it does. */
	readonly confirmation: string;
	readonly name: string;
	readonly node: string;
	/** Its terminals are being stopped. */
	readonly reclaiming: boolean;
	readonly summary: string;
}

/** The saved machines, this computer's capacity, and how the last request ended. */
export interface TerminalSettingsMachinesView {
	/** Add Machine's words, the add while there is one, and how one ended out of sight. */
	readonly add: {
		readonly form: TerminalSettingsMachineAdd | null;
		readonly labels: {
			readonly add: string;
			readonly addMachine: string;
			readonly address: string;
			readonly background: string;
			readonly cancel: string;
			readonly cancelAdd: string;
			/** The address field's example. */
			readonly example: string;
			/** The line under the address: the machine is kept on this computer's version. */
			readonly follows: string;
			readonly hosts: string;
			readonly show: string;
			readonly title: string;
		};
		readonly report: {
			readonly number: number;
			readonly text: string;
			readonly tone: 'error' | 'success';
		} | null;
	};
	readonly added: string | null;
	readonly catalog: 'read' | 'unreadable';
	/** Why no machine connection is reached, or null. */
	readonly hub: string | null;
	/**
	 * The terminals other computers' Sessions run on this computer, one entry per Session in the
	 * order the Lent group lists them: its node, its name as `Luna-PC · Default`, and its numbers.
	 */
	readonly lent: readonly TerminalSettingsLent[];
	readonly local: TerminalSettingsMachineCapacity;
	/** The login question the person waits on, or null. */
	readonly login: TerminalSettingsMachineLogin | null;
	/** The notice of a command login offered to the window, or null. */
	readonly offer: TerminalSettingsMachineOffer | null;
	readonly machines: readonly TerminalSettingsMachine[];
	/** How the last request ended; a new number is a new outcome even with the same words. */
	readonly notice: { readonly number: number; readonly text: string } | null;
	/** Whether saved passwords can be kept, so Saved password applies. */
	readonly passwords: boolean;
	/**
	 * The word of each level's `@machine` mark that names this computer, and every level's Change
	 * machine: its words and its list in the order it takes when it opens.
	 */
	readonly placement: {
		readonly here: string;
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
			readonly thisComputer: string;
			readonly title: string;
			/** Why a Workspace in a linked worktree keeps its machine. */
			readonly worktree: string;
		};
		readonly rows: readonly TerminalSettingsMachineChangeRow[];
	};
}

/** A row of Change machine's list: This computer (null), then every saved machine by band and name. */
interface TerminalSettingsMachineChangeRow {
	readonly band: 'login' | 'low' | 'room' | 'unusable';
	readonly machine: string | null;
}

/**
 * The login question the window shows, worded as the TUI's overlay words it; nothing typed is in
 * it. A login that ended without the person keeps it, with `ended`, until Close.
 */
export interface TerminalSettingsMachineLogin {
	/** Orchbee's asking sentence: one line, or a new host's lead, whole fingerprint and what to type. */
	readonly asked: readonly string[];
	readonly ended: { readonly succeeded: boolean; readonly text: string } | null;
	readonly kind: 'host-key' | 'other' | 'passphrase' | 'password';
	readonly labels: {
		readonly cancel: string;
		readonly close: string;
		/** Where the answer goes while the remember box is clear; null for a new host. */
		readonly privacy: string | null;
		/** Where the answer goes while the remember box is ticked. */
		readonly rememberPrivacy: string;
		readonly sending: string;
		readonly submit: string;
		readonly title: string;
		readonly typeYes: string;
	};
	readonly login: number;
	/** `{name} · {target}`. */
	readonly machine: string;
	/** Why the question asks again, such as a refused password. */
	readonly notice: string | null;
	readonly question: number;
	/** The remember box beside the field, ticked as the login's earlier answer left it. */
	readonly remember: { readonly label: string; readonly ticked: boolean } | null;
	/** The line in the box's place when answers cannot be remembered in this login. */
	readonly rememberLine: string | null;
	/** `ssh`'s own last lines, each marked as said by `ssh`. */
	readonly said: readonly string[];
	/** The answer is on its way; the next question or the end follows. */
	readonly sending: boolean;
}

/** The person's act on the login question named by its `login` and `question`. */
type TerminalSettingsMachineLoginIntent =
	| {
			readonly act: 'login-answer';
			readonly answer: string;
			readonly login: number;
			readonly question: number;
			/** The remember box, when the question offers one. */
			readonly remember: boolean | null;
	  }
	| {
			readonly act: 'login-cancel' | 'login-close' | 'login-trust';
			readonly login: number;
			readonly question: number;
	  };

/** One request about a saved machine, carried out as the TUI's Settings › Machines carries it. */
export type TerminalSettingsMachineIntent =
	| {
			readonly act: 'forget-password' | Exclude<TerminalSettingsMachineAct, 'update-this-computer'>;
			readonly machine: string;
	  }
	| {
			readonly act: 'remove';
			readonly machine: string;
			/**
			 * How the Session's release of the machine ended, where the window asked for one: none of
			 * its terminals runs there any more, some keep running there, or it refused or did not
			 * answer, which keeps the machine.
			 */
			readonly release?: 'ended' | 'failed' | 'running' | undefined;
	  }
	| { readonly act: 'rename'; readonly label: string; readonly machine: string }
	| {
			readonly act: 'set-color';
			readonly color: TerminalSettingsMachineColor;
			readonly machine: string;
	  }
	| {
			readonly act: 'set-updates';
			readonly machine: string;
			readonly updates: TerminalSettingsMachineUpdates;
	  }
	| TerminalSettingsMachineLoginIntent
	| { readonly act: 'add-close' | 'add-hide' | 'add-open' }
	/** The address field's text, which the view reads back. */
	| { readonly act: 'add-read'; readonly address: string }
	/** The page has said report `number`. */
	| { readonly act: 'add-seen'; readonly number: number }
	/** Stops the terminals the Lent group's Session `node` runs here. */
	| { readonly act: 'reclaim'; readonly node: string }
	| { readonly act: 'offer-accept' | 'offer-decline'; readonly login: number }
	| {
			/** The machine takes its host's name; its page renames it once saved. */
			readonly act: 'add';
			readonly address: string;
			readonly color: TerminalSettingsMachineColor;
	  };

/** Settings › Machines: the window's saved machines, which its Main's machines process reports. */
export interface TerminalSettingsMachines {
	/** Null until the first report; Settings has no Machines category until then. */
	getSnapshot(): TerminalSettingsMachinesView | null;
	request(intent: TerminalSettingsMachineIntent): void;
	/** Has the machines' free capacity read while shown, until the returned call. */
	showCapacity(): () => void;
	subscribe(listener: () => void): () => void;
}

/** The device's installed font families; Desktop and capable browsers answer from Local Font Access. */
export interface TerminalSettingsFontCatalog {
	/** The families by name, or null when the listing was refused or failed. */
	listFamilies(): Promise<readonly string[] | null>;
}

/** The Server catalog also supplies names for Agents that have not been installed yet. */
export interface AgentLaunchCatalogSource {
	getSnapshot(): Pick<WorkbenchAgentCatalog, 'agents'> | null;
	subscribe(listener: () => void): () => void;
}

export interface TerminalSettingsSurfaceProps {
	readonly agentCatalog?: AgentLaunchCatalogSource | undefined;
	/** What About shows; without it Settings has no About category. */
	readonly about?: TerminalSettingsAbout | undefined;
	readonly applicationLocaleController: ApplicationLocaleController;
	readonly controller: TerminalSettingsController;
	/** Settings › File Bar; without it Settings has no File Bar category. */
	readonly fileBarOffered?: boolean | undefined;
	/** The font row lists installed families from it; without it the row takes a typed family. */
	readonly fontCatalog?: TerminalSettingsFontCatalog | undefined;
	/** Settings › Machines; without it, or before its first report, Settings has no Machines category. */
	readonly machines?: TerminalSettingsMachines | undefined;
	/** Opens Settings on this category instead of General; stories and tests use it. */
	readonly initialCategory?: TerminalSettingsCategory | undefined;
	readonly keyboardShortcutController: KeyboardShortcutSettingsController;
	readonly keyboardShortcutPlatform: KeyboardShortcutPlatform;
	/** The configured command holding each default shortcut it took, by shortcut id. */
	readonly keyboardShortcutsTakenByConfiguredCommands?: ReadonlyMap<string, string> | undefined;
	readonly macosTerminalInputSettingsController?: MacosTerminalInputSettingsController | undefined;
	/**
	 * Closes Settings and opens the settings file in the window's own editor, with the cursor at `place`;
	 * absent while the window opens no file of this computer.
	 */
	readonly onOpenSettingsFile?:
		| ((place?: { readonly column: number; readonly line: number }) => void)
		| undefined;
	readonly onRequestClose: () => void;
	/** Opens the page where more Agents are requested; absent where no external browser is wired. */
	readonly requestAgent?: (() => void) | undefined;
	readonly terminalDefaultSettingsControl?: TerminalDefaultSettingsControl | undefined;
	readonly terminalFeedbackSettingsController?: TerminalFeedbackSettingsController | undefined;
	readonly terminalInteractionSettingsController?:
		| TerminalInteractionSettingsController
		| undefined;
	/** The host's folder dialog; absent where the host has none, and folders are typed. */
	readonly selectFolder?: TerminalSettingsFolderPicker | undefined;
	readonly terminalLaunchProfileClient?: TerminalLaunchProfileControl | undefined;
	/** Whether the Session serves web pages; the settings that govern them show only then. */
	readonly webPagesOffered?: boolean | undefined;
}

export interface TerminalColorThemeOptionView {
	readonly id: string;
	readonly name: string;
	readonly theme: TerminalColorTheme;
}

export interface TerminalColorThemeListView {
	/** Whether the app appearance shows this list's themes now. */
	readonly inUse: boolean;
	readonly label: string;
	/** Why the list does not apply while the app appearance is fixed to the other polarity. */
	readonly note: string | null;
	readonly options: readonly TerminalColorThemeOptionView[];
	readonly polarity: 'dark' | 'light';
	/** The theme the slot shows: its own, or the default one for an id this build does not ship. */
	readonly selected: TerminalColorThemeOptionView;
	readonly selectedId: string;
	readonly settingId: string;
}
import type { WorkbenchAgentCatalog } from '@orchbee/workbench-client-protocol';
