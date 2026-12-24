import type { ActionAvailability, ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { MessageDescriptor } from '@orchbee/i18n';
import type { DroppedPathPlatform } from '@orchbee/terminal/dropped-paths';
import type { ProductIconName } from '@orchbee/ui/components';

import type {
	FilePathRules,
	FileResource,
	FileResult,
	FileWorkspaceSession,
} from '../../file-session';

/** The sessions whose Git asks this window: the one it shows, and each one an operation keeps. */
export interface SourceControlGitSessions {
	/**
	 * Runs `enter` for each of these sessions, now or as it joins them, and what `enter` returned as
	 * the session leaves them, until the returned call.
	 */
	each(enter: (session: FileWorkspaceSession) => () => void): () => void;
	/**
	 * Keeps a session open and its Git's prompts in this window until the returned call, whichever
	 * Workspace the window shows: a push outlasts a switch to another Workspace, and a commit waits
	 * while its message's tab is open.
	 */
	keep(session: FileWorkspaceSession): () => void;
}

/** The window's modal dialog, where Source Control asks what VS Code's Git asks in one. */
export interface SourceControlQuestions {
	/** The index of the answer chosen, or null for Cancel and for a question that could not show. */
	ask(
		question: {
			/** The answers besides Cancel, the primary one first, which takes the keys. */
			readonly answers: readonly string[];
			readonly cancel: string;
			/** What follows from the answer, below the message; empty for nothing. */
			readonly detail: string;
			readonly message: string;
		},
		signal: AbortSignal,
	): Promise<number | null>;
}

/** A row of a quick pick: an item to choose, or a separator with an optional label. */
export type SourceControlPickEntry<Value> =
	| {
			readonly description?: string | undefined;
			readonly icon?: { readonly kind: 'product'; readonly name: ProductIconName } | undefined;
			readonly id: string;
			readonly kind: 'item';
			readonly label: string;
			readonly value: Value;
	  }
	| { readonly kind: 'separator'; readonly label?: string | undefined };

type SourceControlQuickInputOutcome<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| { readonly kind: 'cancelled' };

/** What a quick pick asks. */
export interface SourceControlPickRequest<Value> {
	readonly entries: readonly SourceControlPickEntry<Value>[];
	/** Keeps the pick open when focus leaves it; Escape still cancels. */
	readonly ignoreFocusOut?: boolean | undefined;
	/** Finds the items once the pick shows, which is busy until they come. */
	readonly load?:
		| ((signal: AbortSignal) => Promise<readonly SourceControlPickEntry<Value>[]>)
		| undefined;
	readonly placeholder?: string | undefined;
	/** Finds the rows for each text typed, in place of the filter; first for the text it starts with. */
	readonly provide?:
		| ((
				text: string,
				show: (update: {
					/** Shown while more rows for the same text are still coming. */
					readonly busy?: boolean | undefined;
					readonly entries: readonly SourceControlPickEntry<Value>[];
					/** Whether the active row stays active; without it, a text's later rows keep it. */
					readonly keepActive?: boolean | undefined;
				}) => void,
				signal: AbortSignal,
		  ) => void)
		| undefined;
	/** Ends the pick as cancelled once it aborts, as when what it asks about goes away. */
	readonly signal?: AbortSignal | undefined;
	readonly title?: string | undefined;
}

/** What a quick pick of several items asks. */
interface SourceControlPickManyRequest<Value> {
	/** What stays checked once the check of one item changed. */
	readonly change?: ((checked: readonly string[], itemId: string) => readonly string[]) | undefined;
	/** The items checked first, by their identities. */
	readonly checked: readonly string[];
	/** Finds the items once the pick shows, which is busy until they come; a failure cancels it. */
	readonly load: (signal: AbortSignal) => Promise<readonly SourceControlPickEntry<Value>[]>;
	readonly placeholder?: string | undefined;
	/** Ends the pick as cancelled once it aborts, as when what it asks about goes away. */
	readonly signal?: AbortSignal | undefined;
	readonly title?: string | undefined;
}

/** The window's shared quick input, where Source Control asks what VS Code's Git asks there. */
export interface SourceControlQuickInput {
	pick<Value>(
		request: SourceControlPickRequest<Value>,
	): Promise<SourceControlQuickInputOutcome<Value>>;
	/** Picks several items, each with a check. */
	pickMany<Value>(
		request: SourceControlPickManyRequest<Value>,
	): Promise<SourceControlQuickInputOutcome<readonly Value[]>>;
	/**
	 * One line of text, such as a commit message VS Code asks for when the input is empty, or a
	 * credential Git asks for.
	 */
	input(request: {
		/** Keeps the field open when focus leaves it; Escape still cancels. */
		readonly ignoreFocusOut?: boolean | undefined;
		/** Masks what is typed. */
		readonly password?: boolean | undefined;
		readonly placeholder?: string | undefined;
		readonly prompt?: string | undefined;
		/** Ends the field as cancelled once it aborts, as when Git stops waiting for the answer. */
		readonly signal?: AbortSignal | undefined;
		readonly title?: string | undefined;
		/** Checks each text; an answer of `error` severity keeps Enter from accepting it. */
		readonly validate?:
			| ((
					value: string,
					signal: AbortSignal,
			  ) => Promise<{
					readonly message: string;
					readonly severity: 'error' | 'info' | 'warning';
			  } | null>)
			| undefined;
		/** The text it starts with. */
		readonly value?: string | undefined;
	}): Promise<SourceControlQuickInputOutcome<string>>;
}

/** The text of a Workspace's files that is not on disk, which a stash leaves out. */
export interface SourceControlUnsavedFiles {
	/**
	 * The files below this folder on the session's machine with unsaved text in its Workspace's tabs,
	 * new files without one apart.
	 */
	list(session: SourceControlFilesPlace, folder: string, rules: FilePathRules): readonly string[];
	/** Saves these files; one that cannot be saved tells so and keeps its text. */
	save(
		session: SourceControlFilesPlace,
		paths: readonly string[],
		rules: FilePathRules,
	): Promise<void>;
}

/** The Workspace whose tabs hold the files, and the machine they are on. */
type SourceControlFilesPlace = Pick<FileWorkspaceSession, 'machine' | 'workspaceId'>;

/** The overlay's text editors, where Add to .gitignore writes, as VS Code's Git edits the document it shows. */
export interface SourceControlTextFiles {
	/**
	 * Adds lines after a file's text in its tab, which shows with the keys, and saves it with what the
	 * tab held unsaved; a file that is not there is created with them. False where the tab could not
	 * take or save them, which it tells itself.
	 */
	appendLines(
		context: Pick<ActionExecutionContext, 'signal' | 'source'>,
		file: {
			readonly lines: readonly string[];
			readonly resource: FileResource;
			readonly rules: FilePathRules;
			/** The terminal whose files these are, by its Presentation; null for the Workspace's own. */
			readonly terminal: string | null;
			readonly workspaceId: string;
		},
	): Promise<FileResult<boolean>>;
}

/** Orchbee's worktree flows, which tell their own progress and failures. */
export interface SourceControlWorktrees {
	/** Asks for a worktree of this repository, creates it and opens it in a Workspace. */
	create(worktree: {
		readonly repository: string;
		readonly workspaceId: string;
	}): Promise<ActionResult<void>>;
	/** Opens a worktree of this repository in a Workspace, the one that stands in it if any does. */
	open(worktree: {
		readonly path: string;
		readonly repository: string;
		readonly workspaceId: string;
	}): Promise<ActionResult<void>>;
	/** Whether a Workspace stands in this worktree, which only its removal deletes. */
	removable(path: string, rules: FilePathRules): boolean;
	/** Asks, closes the Workspace that stands in this worktree and deletes the worktree. */
	remove(path: string, rules: FilePathRules): Promise<ActionResult<void>>;
}

/** Paths of changed files, typed into a terminal for the shell of the machine that holds them. */
interface SourceControlTerminalPaths {
	readonly paths: readonly string[];
	readonly platform: DroppedPathPlatform;
}

/**
 * The Workbench's terminals, where a repository's Open in Integrated Terminal opens a Tab, and
 * Orchbee's Insert Path into Terminal types into the current one.
 */
export interface SourceControlTerminals {
	/** Types the paths as a drop on the current terminal does, which gives it the keys. */
	insertPaths(
		context: ActionExecutionContext,
		paths: SourceControlTerminalPaths,
	): Promise<ActionResult<void>>;
	/** Whether the current terminal takes the paths now; hidden while there is none. */
	insertPathsAvailability(paths: SourceControlTerminalPaths): ActionAvailability;
	/** What the menu calls it, by whether a conversation shows in the current terminal's place. */
	insertPathsTitle(): MessageDescriptor;
	/** Opens a Tab at the directory as New Tab opens one, which selects it and gives it the keys. */
	openTab(
		context: ActionExecutionContext,
		tab: { readonly cwd: string; readonly workspaceId: string },
	): Promise<ActionResult<void>>;
}

/**
 * The Workbench's notification cards, where Source Control tells what VS Code's Git tells there, and
 * what their buttons show.
 */
export interface SourceControlNotifications {
	notify(request: {
		readonly buttons?: readonly string[] | undefined;
		readonly message: string;
		readonly severity: 'error' | 'info' | 'warning';
		/** Withdraws the card as dismissed once it aborts, as when its Workspace is left. */
		readonly signal?: AbortSignal | undefined;
	}): Promise<{ readonly index: number; readonly kind: 'chosen' } | { readonly kind: 'dismissed' }>;
	/** Shows a Workspace's Source Control, with the keys. */
	showChanges(workspaceId: string): void;
	/** Opens what a session's Git ran and wrote in its Workspace's overlay, with the keys. */
	showGitOutput(session: Pick<FileWorkspaceSession, 'terminal' | 'workspaceId'>): void;
}
