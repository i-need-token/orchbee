import type { ProductIconName } from '@orchbee/ui/components';

/** What a drag in the graph carries: commits, in the order the graph lists them, or a branch or tag. */
export type GraphDragged =
	| { readonly commits: readonly string[]; readonly kind: 'commits' }
	| { readonly kind: 'reference'; readonly name: string };

/** What a drag can be dropped on. */
export type GraphDropPlace =
	| { readonly commit: string; readonly kind: 'commit' }
	| { readonly kind: 'reference'; readonly name: string };

/** What a menu of the graph is opened on. */
export type GraphMenuTarget =
	/** All local branches together. */
	| { readonly kind: 'branches' }
	| { readonly commit: string; readonly kind: 'commit' }
	/** Several commits, in the order the graph lists them. */
	| { readonly commits: readonly string[]; readonly kind: 'commits' }
	/** Something dragged onto something else. */
	| { readonly dragged: GraphDragged; readonly kind: 'drop'; readonly onto: GraphDropPlace }
	/** A branch or tag, by its full name. */
	| { readonly kind: 'reference'; readonly name: string }
	| { readonly commit: string; readonly kind: 'stash' }
	| { readonly kind: 'uncommitted' }
	/** Another working tree, by its path. */
	| { readonly kind: 'worktree'; readonly path: string };

/** One row of a menu of the graph. */
export interface GraphMenuItem {
	/** Whether it loses work, which its look says. */
	readonly destructive?: boolean | undefined;
	/** Why it cannot run now, in a few plain words; undefined while it can. */
	readonly disabled?: string | undefined;
	/** Git's own word for it, which shows where others say why they cannot run. */
	readonly hint?: string | undefined;
	readonly icon: ProductIconName;
	readonly id: string;
	/** The rows of the menu it opens, instead of running anything. */
	readonly items?: readonly GraphMenuGroup[] | undefined;
	readonly label: string;
	readonly run: () => void;
	readonly shortcut?: string | undefined;
}

/** The rows between two separators. */
export type GraphMenuGroup = readonly GraphMenuItem[];
