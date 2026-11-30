import type { FileWorkspaceSession } from '../../file-session';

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
			readonly id: string;
			readonly kind: 'item';
			readonly label: string;
			readonly value: Value;
	  }
	| { readonly kind: 'separator'; readonly label?: string | undefined };

type SourceControlQuickInputOutcome<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| { readonly kind: 'cancelled' };

/** The window's shared quick input, where Source Control asks what VS Code's Git asks there. */
export interface SourceControlQuickInput {
	pick<Value>(request: {
		readonly entries: readonly SourceControlPickEntry<Value>[];
		/** Keeps the pick open when focus leaves it; Escape still cancels. */
		readonly ignoreFocusOut?: boolean | undefined;
		readonly placeholder?: string | undefined;
		/** Ends the pick as cancelled once it aborts, as when what it asks about goes away. */
		readonly signal?: AbortSignal | undefined;
		readonly title?: string | undefined;
	}): Promise<SourceControlQuickInputOutcome<Value>>;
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
	}): Promise<SourceControlQuickInputOutcome<string>>;
}

/** The Workbench's notification cards, where Source Control tells what VS Code's Git tells there. */
export interface SourceControlNotifications {
	notify(request: {
		readonly buttons?: readonly string[] | undefined;
		readonly message: string;
		readonly severity: 'error' | 'info' | 'warning';
		/** Withdraws the card as dismissed once it aborts, as when its Workspace is left. */
		readonly signal?: AbortSignal | undefined;
	}): Promise<{ readonly index: number; readonly kind: 'chosen' } | { readonly kind: 'dismissed' }>;
}
