/**
 * A page of the Agent's own that stands in its input box's place, such as its settings or its
 * plugins, which the person works in from a card.
 */

/** One of the views of a page, which shows once it is chosen. */
interface AgentPageTab {
	readonly label: string;
	readonly current: boolean;
}

/** The field of a page, which searches its rows or takes a value. */
interface AgentPageField {
	/** What it holds. */
	readonly text: string;
	/** What it is for, in the Agent's words; null where it says nothing. */
	readonly hint: string | null;
	readonly search: boolean;
	/** Whether text for it can be sent to the Agent. */
	readonly fillable: boolean;
}

/** One field of a form, in which a page asks for several values at once. */
export interface AgentPageFormField {
	/** What it is for, in the Agent's words. */
	readonly label: string;
	/** What the Agent says of it; null for nothing. */
	readonly about: string | null;
	/** What it holds, as far as the Agent shows that. */
	readonly text: string;
	/** Whether it may hold more than that. */
	readonly cut: boolean;
	/** Whether the page takes the form only once it holds something. */
	readonly required: boolean;
}

/**
 * One row of a page: a line of text, which is empty between two paragraphs; the title of the rows
 * under it; a choice; more on the choice above it; or a button of the page.
 */
export interface AgentPageRow {
	readonly kind: 'button' | 'choice' | 'detail' | 'heading' | 'text';
	readonly text: string;
	/** What a choice is set to, beside it; null for none. */
	readonly value: string | null;
	/**
	 * Whether the page's mark stands on the choice, which its actions on a row are for, or on the
	 * button.
	 */
	readonly marked: boolean;
	/** Whether the choice is on; null for one that is neither on nor off. */
	readonly checked: boolean | null;
	/** Whether the open choice above it offers it. */
	readonly nested: boolean;
}

/** Something a page can do, on the choice its mark stands on or on the page itself. */
export interface AgentPageAction {
	/** What the Agent takes it by; the person never sees it. */
	readonly key: string;
	/** What it does, in the Agent's words. */
	readonly label: string;
	readonly onRow: boolean;
}

/** What a page asks before it goes on, which takes nothing but an answer then. */
export interface AgentPageAsk {
	/** The question, in the Agent's words. */
	readonly question: string;
	/** The words of the choice it asks about; null where it asks about the page itself. */
	readonly about: string | null;
	/** What the Agent takes a yes and a no by; the person never sees them. */
	readonly yes: string;
	readonly no: string;
}

/** A page of the Agent's own, as far as the Agent shows it. */
export interface AgentPage {
	/** Empty where the Agent scrolled past it. */
	readonly title: string;
	/** What the Agent says beside the title; null for nothing. */
	readonly note: string | null;
	readonly tabs: readonly AgentPageTab[];
	readonly field: AgentPageField | null;
	/**
	 * The fields of its form, empty where it has none. A low terminal shows only some of them, and
	 * others once the Agent misses what these hold.
	 */
	readonly form: readonly AgentPageFormField[];
	readonly rows: readonly AgentPageRow[];
	/** Which of all its rows show, where only a part does; null where all do. */
	readonly window: {
		readonly first: number;
		readonly last: number;
		readonly total: number;
	} | null;
	readonly actions: readonly AgentPageAction[];
	/** What it asks now; null for nothing. */
	readonly ask: AgentPageAsk | null;
	/** Whether it can be closed; else only one of its choices leaves it. */
	readonly closable: boolean;
}

/** A choice or form field of a page by its words, below `above` such ones with the same words. */
export interface AgentPageChoice {
	readonly text: string;
	readonly above: number;
}

/**
 * What the person does on the page titled `page`: closes it, shows one of its views, puts text in
 * its field or in one of its form, or takes one of its actions, on a choice or, for null, on the
 * page itself. `go-back` goes back to before the message that a choice of the page listing them
 * stands for, as the action on it does, but leaves files as they are.
 */
export type AgentPageStep =
	| { readonly kind: 'close' }
	| {
			readonly kind: 'fill';
			readonly page: string;
			/** The one of its form; null for a page whose only field is no form's. */
			readonly field: AgentPageChoice | null;
			readonly text: string;
	  }
	| { readonly kind: 'go-back'; readonly page: string; readonly row: AgentPageChoice }
	| {
			readonly kind: 'press';
			readonly page: string;
			readonly key: string;
			readonly row: AgentPageChoice | null;
	  }
	| { readonly kind: 'tab'; readonly page: string; readonly tab: string };
