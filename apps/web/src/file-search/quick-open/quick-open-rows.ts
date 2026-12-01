import type { FileResource } from '../../file-session';
import type { FuzzyRange, QuickOpenLink, QuickOpenRange } from '../model';
import type { TextSearchPlace } from '../text-search';

/**
 * Where a file Quick Open lists came from: its history, the file search, or a path typed in the
 * field. A history entry and a typed path may lie outside the root, so they open with a grant.
 */
export type QuickOpenSource = 'file' | 'history' | 'typed';

/** What a row of Quick Open is for. */
export type QuickOpenValue =
	/** A file to open. */
	| {
			readonly kind: 'file';
			readonly resource: FileResource;
			readonly source: QuickOpenSource;
	  }
	/** A file the text was found in, or one of its matches, which opens there. */
	| {
			readonly at: TextSearchPlace;
			readonly kind: 'found';
			readonly range: QuickOpenRange | null;
			readonly resource: FileResource;
	  }
	/** A link to open; null for text that is an invalid one. */
	| { readonly kind: 'link'; readonly link: QuickOpenLink | null }
	/** What was found past the rows shown, which the Search view shows from there on. */
	| { readonly at: TextSearchPlace; readonly kind: 'more' }
	/** A prefix the help lists. */
	| { readonly kind: 'prefix' };

/** What of a row's label and description shows as matched. */
export interface QuickOpenHighlights {
	readonly description?: readonly FuzzyRange[] | undefined;
	readonly label?: readonly FuzzyRange[] | undefined;
}

/** A button of Quick Open, as the Workbench's quick pick takes it. */
export interface QuickOpenButton {
	readonly hoverIcon?: 'close' | undefined;
	readonly icon: 'close' | 'go-to-file' | 'go-to-search' | 'search' | 'unsaved';
	readonly id: string;
	readonly label: string;
}

/** One row of Quick Open, as the Workbench's quick pick takes it. */
export type QuickOpenEntry =
	| {
			readonly accessibleName?: string | undefined;
			readonly buttons?: readonly QuickOpenButton[] | undefined;
			readonly completes?: string | undefined;
			readonly description?: string | undefined;
			readonly highlights?: QuickOpenHighlights | undefined;
			readonly icon?:
				| { readonly kind: 'file'; readonly name: string; readonly path: string }
				| { readonly kind: 'product'; readonly name: 'ellipsis' | 'link-external' }
				| undefined;
			readonly id: string;
			readonly keys?: string | undefined;
			readonly kind: 'item';
			readonly label: string;
			readonly value: QuickOpenValue;
	  }
	| {
			readonly actions?:
				| {
						readonly buttons: readonly QuickOpenButton[];
						readonly id: string;
						readonly value: QuickOpenValue;
				  }
				| undefined;
			readonly description?: string | undefined;
			readonly kind: 'separator';
			readonly label?: string | undefined;
	  };

/** The rows Quick Open shows for one text, as the Workbench's quick pick takes them. */
export interface QuickOpenUpdate {
	readonly busy?: boolean | undefined;
	readonly empty?: string | undefined;
	readonly entries: readonly QuickOpenEntry[];
	readonly fieldButtons?: readonly QuickOpenButton[] | undefined;
	readonly keepActive?: boolean | undefined;
	readonly placeholder?: string | undefined;
	readonly text?: string | undefined;
}
