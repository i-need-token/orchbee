import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { GraphDropPlace, GraphMenuTarget } from '../../types/graph-menu';

/**
 * What an act of the graph is done to: what a menu opened on, the whole repository, or a change. A
 * drop only opens a menu, whose rows act on one of these.
 */
export type GraphActTarget =
	| Exclude<GraphMenuTarget, { readonly kind: 'drop' }>
	/** A branch, by its full name, and where it is to go. */
	| { readonly branch: string; readonly kind: 'move'; readonly onto: GraphDropPlace }
	/** A change made here that can still be undone, by its number. */
	| { readonly change: number; readonly kind: 'change' }
	| { readonly kind: 'repository' }
	/** A tag, by its full name, and the remote it is to go to. */
	| { readonly kind: 'send'; readonly remote: string; readonly tag: string };

/** Everything that can be done from the graph; each is the semantic Action `git-graph.<kind>`. */
export type GraphActKind =
	| 'abort'
	| 'apply-stash'
	/** Deletes the local branches that are finished, or those a person chooses. */
	| 'clean-up'
	| 'combine'
	| 'compare'
	| 'compare-branch'
	| 'continue'
	| 'copy-link'
	| 'copy-message'
	| 'copy-name'
	| 'create-branch'
	| 'create-tag'
	| 'delete-branch'
	| 'delete-remote-branch'
	| 'delete-tag'
	| 'discard'
	| 'drop-stash'
	| 'edit'
	| 'fetch'
	/** Also forgets the branches that a remote no longer has. */
	| 'fetch-prune'
	/** Takes the branch checked out to a commit that has all of its own already. */
	| 'forward'
	| 'merge'
	| 'move-branch'
	| 'open-web'
	| 'pick'
	| 'pop-stash'
	| 'positions'
	| 'pull'
	| 'push'
	| 'push-tag'
	| 'push-up-to'
	| 'rebase'
	| 'remove'
	| 'rename'
	| 'reset'
	| 'revert'
	| 'reword'
	| 'show-changes'
	| 'show-place'
	/** Goes to a tag's commit, where the details show what the tag says. */
	| 'show-tag'
	| 'skip'
	| 'stash'
	| 'switch'
	| 'take-back'
	| 'undo'
	| 'update'
	| 'upstream';

/** Does one act; every question it asks and everything it tells is part of it. */
export type GraphActRun = (
	context: ActionExecutionContext,
	target: GraphActTarget,
) => Promise<ActionResult<void>>;

export type GraphActRuns = Readonly<Record<GraphActKind, GraphActRun>>;
