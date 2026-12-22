import type { AgentPageChoice } from '../../../../../../../../agent-conversation-model';
import type { EditDiff, FileDecision } from '../../../../../../../../agent-conversation-policy';

/** Something a page tells by a name for it, as what a background task ran. */
export interface PageFact {
	readonly label: string;
	readonly value: string;
}

/** Another page a page points to, on the web. */
export interface PageLink {
	readonly href: string;
	/** What the page calls it; null for an address that stands there bare. */
	readonly label: string | null;
}

/** How long ago something was, as exactly as a page tells. */
export interface PageAge {
	readonly count: number;
	readonly unit: 'day' | 'hour' | 'minute' | 'second';
}

/** What the page that lists the person's messages tells of one of them. */
export interface PageMessage {
	/** How long ago it went; null where the page does not tell. */
	readonly age: PageAge | null;
	/** What the Agent changed in files for it; null for nothing. */
	readonly changed: {
		readonly added: number;
		readonly files: number;
		readonly removed: number;
	} | null;
	/** Whether the conversation can still go back to it. */
	readonly kept: boolean;
	/** What the person decided about files, where that is the message; empty for one they sent. */
	readonly decisions: readonly FileDecision[];
}

/** A choice of a page without the marks Antigravity CLI draws beside its words. */
export interface PageChoice {
	readonly key: string;
	/** How a step names it. */
	readonly at: AgentPageChoice;
	readonly text: string;
	/** The title of the rows it stands under; null for none. */
	readonly heading: string | null;
	/** Whether it adds something to the page. */
	readonly adds: boolean;
	/** How many more choices it shows once chosen; null for one that shows none. */
	readonly more: number | null;
	/** The time of day it is from; null for one that has none. */
	readonly time: string | null;
	/** What it is set to, or what it is; null for neither. */
	readonly value: string | null;
	readonly checked: boolean | null;
	/** Whether it is the one that applies now. */
	readonly current: boolean;
	/** Whether the page's mark stands on it, or on what it offers. */
	readonly marked: boolean;
	/** What the page tells of it where it is a message of the person's; null for any other choice. */
	readonly message: PageMessage | null;
	/**
	 * What became of a file to review, how a server stands, or whether a plugin of the marketplace is
	 * installed; null for any other choice.
	 */
	readonly state: 'approved' | 'down' | 'installed' | 'off' | 'rejected' | 'starting' | 'up' | null;
	/** More on it, once it is open. */
	readonly details: readonly PageEntry[];
	/** What it offers, once it is open. */
	readonly options: readonly PageChoice[];
}

/** One part of a page, which the card draws in one way. */
export type PageEntry =
	| { readonly kind: 'changes'; readonly key: string; readonly diff: EditDiff }
	| { readonly kind: 'choice'; readonly key: string; readonly choice: PageChoice }
	| { readonly kind: 'facts'; readonly key: string; readonly facts: readonly PageFact[] }
	| { readonly kind: 'heading'; readonly key: string; readonly text: string }
	| { readonly kind: 'links'; readonly key: string; readonly links: readonly PageLink[] }
	/** Lines whose places matter, as a program's output or a table. */
	| { readonly kind: 'output'; readonly key: string; readonly text: string }
	| { readonly kind: 'text'; readonly key: string; readonly lines: readonly string[] };

export interface PageLayout {
	readonly entries: readonly PageEntry[];
	/** Whether what stands beside the choices describes them, rather than what they are set to. */
	readonly described: boolean;
}
