import type { GitRewriteStep } from '../../../file-session';

/** A commit as a dialog lists it; its subject is null while it is being read. */
export interface GraphDialogCommit {
	readonly commit: string;
	readonly subject: string | null;
}

/** A file as a dialog lists it. */
export interface GraphDialogFile {
	/** Its folder below the repository's; empty for one that is right in it. */
	readonly folder: string;
	readonly name: string;
}

/** How much a part of a dialog asks for attention: `danger` only for what is lost. */
type GraphDialogTone = 'danger' | 'plain' | 'warning';

/** Something a dialog lists with a check box. */
export interface GraphCheckRow {
	/** Whether what `detail` says is still being found out. */
	readonly busy: boolean;
	readonly checked: boolean;
	/** What its check means for it, or why it can have none. */
	readonly detail: string;
	readonly disabled: boolean;
	readonly id: string;
	readonly label: string;
	readonly time: string;
	readonly tone: GraphDialogTone;
}

/** One of the ways to do what a dialog is about. */
interface GraphDialogWay {
	readonly choose: () => void;
	readonly chosen: boolean;
	readonly destructive?: boolean | undefined;
	/** What it means, in a plain sentence. */
	readonly detail: string;
	readonly id: string;
	readonly label: string;
	/** Git's own word for it. */
	readonly term?: string | undefined;
}

/** One commit of a history that is being edited. */
export interface GraphPlanRow {
	readonly action: GitRewriteStep['action'];
	readonly commit: string;
	/** The new message of a `reword` as it is written; null while the old one is read. */
	readonly message: string | null;
	/** Why the history cannot become this, said on the row it is about; null where it can. */
	readonly problem: string | null;
	readonly subject: string | null;
}

/** A place a branch was at. */
export interface GraphPositionRow {
	/** What moved the branch there. */
	readonly cause: string;
	/** Whether Git no longer has the commit. */
	readonly gone: boolean;
	readonly id: string;
	/** Whether the branch is there now. */
	readonly now: boolean;
	readonly subject: string | null;
	readonly time: string;
}

/** One part of a dialog, between its sentence and its command. */
export type GraphDialogBlock =
	| {
			readonly checked: boolean;
			readonly hint?: string | undefined;
			readonly id: string;
			readonly kind: 'check';
			readonly label: string;
			readonly onChange: (checked: boolean) => void;
	  }
	| {
			/** The label of the box that checks all of them. */
			readonly all: string;
			readonly id: string;
			readonly kind: 'checklist';
			readonly label: string;
			readonly onCheck: (rows: readonly string[], checked: boolean) => void;
			/** Whether the person checked any themselves, or took the check from one. */
			readonly picked: boolean;
			readonly rows: readonly GraphCheckRow[];
	  }
	| {
			readonly id: string;
			readonly kind: 'choice';
			readonly label: string;
			readonly onChange: (value: string) => void;
			readonly options: readonly { readonly label: string; readonly value: string }[];
			readonly value: string;
	  }
	| {
			/** What follows from the list, said below it. */
			readonly after?: string | undefined;
			readonly commits: readonly GraphDialogCommit[];
			readonly id: string;
			readonly kind: 'commits';
			/** How many more there are than the ones listed. */
			readonly more: number;
			readonly text: string;
			readonly tone: GraphDialogTone;
	  }
	| {
			/** Whether what it says is still being found out. */
			readonly busy?: boolean | undefined;
			readonly id: string;
			readonly kind: 'note';
			readonly text: string;
			readonly tone: GraphDialogTone;
	  }
	| {
			readonly files: readonly GraphDialogFile[];
			readonly id: string;
			readonly kind: 'files';
			readonly more: number;
			readonly text: string;
			readonly tone: GraphDialogTone;
	  }
	| {
			readonly id: string;
			readonly kind: 'plan';
			readonly label: string;
			readonly onAct: (commit: string, action: GitRewriteStep['action']) => void;
			readonly onMessage: (commit: string, message: string) => void;
			/** Moves a commit to stand above another one of the list, or last for null. */
			readonly onMove: (commit: string, before: string | null) => void;
			/** The newest first, as the graph shows them. */
			readonly rows: readonly GraphPlanRow[];
	  }
	| {
			readonly chosen: string | null;
			readonly id: string;
			readonly kind: 'positions';
			readonly label: string;
			readonly onChoose: (id: string) => void;
			/** The latest first. */
			readonly rows: readonly GraphPositionRow[];
	  }
	| {
			/** Whether the dialog waits for this answer, so that the keys start here. */
			readonly asks?: boolean | undefined;
			readonly hint?: string | undefined;
			readonly id: string;
			readonly kind: 'text';
			readonly label: string;
			/** What to do about a text that is missing, said once the person goes on without it. */
			readonly missing?: string | undefined;
			readonly multiline?: boolean | undefined;
			readonly onChange: (value: string) => void;
			readonly optional?: boolean | undefined;
			/** What is wrong with the text, said while it is typed. */
			readonly problem?: string | undefined;
			/** Null while the text to start with is being read. */
			readonly value: string | null;
	  }
	| {
			readonly id: string;
			readonly kind: 'ways';
			readonly label: string;
			readonly options: readonly GraphDialogWay[];
	  };

interface GraphDialogAnswer {
	readonly destructive?: boolean | undefined;
	readonly disabled?: boolean | undefined;
	readonly label: string;
}

/** What a dialog says and asks, for the choices made in it so far. */
export interface GraphDialogContent<Other extends string = never> {
	readonly blocks: readonly GraphDialogBlock[];
	/** What it runs, for a person who knows Git; null where nothing of Git's stands for it. */
	readonly command: string | null;
	/** The answers besides the primary one and Cancel. */
	readonly others?: readonly (GraphDialogAnswer & { readonly id: Other })[] | undefined;
	/** The answer Enter gives; one that has no ID is `primary`. */
	readonly primary: GraphDialogAnswer & { readonly id?: Other | undefined };
	/** What will happen, in one sentence; null where the title says it all. */
	readonly summary: string | null;
	readonly title: string;
}

interface GraphDialogButton {
	readonly destructive: boolean;
	readonly disabled: boolean;
	readonly id: string;
	readonly label: string;
	/** Gives the answer; the block to look at instead, by its ID, while something in it is missing. */
	readonly run: () => string | null;
}

/** The dialog that is open. */
export interface GraphDialog {
	readonly blocks: readonly GraphDialogBlock[];
	readonly cancel: () => void;
	readonly command: string | null;
	/** Another one for each dialog, however alike they are. */
	readonly id: number;
	readonly others: readonly GraphDialogButton[];
	readonly primary: GraphDialogButton;
	readonly summary: string | null;
	readonly title: string;
}
