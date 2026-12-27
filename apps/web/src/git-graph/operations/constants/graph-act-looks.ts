import { gitGraphOperationsMessages, sourceControlMessages } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import type { GraphActKind } from '../types/graph-act';
import type { GraphMessage } from '../types/graph-act-availability';

const messages = gitGraphOperationsMessages;

interface GraphActLook {
	/** Whether it loses something others may still want. */
	readonly destructive?: boolean;
	readonly icon: ProductIconName;
	/** What it does, whatever it is done to. */
	readonly title: GraphMessage;
	/** Git's own word for it, for a person who meets that elsewhere. */
	readonly word?: GraphMessage;
}

/** How each act shows wherever it is offered. */
export const GRAPH_ACT_LOOKS: Readonly<Record<GraphActKind, GraphActLook>> = {
	abort: { icon: 'stop', title: messages.bannerAbort },
	'apply-stash': { icon: 'git-stash-apply', title: messages.menuStashApply },
	'clean-up': { icon: 'clear-all', title: messages.cleanTitle },
	combine: { icon: 'collapse-all', title: messages.combineSubmit, word: messages.wordSquash },
	compare: { icon: 'compare-changes', title: messages.menuCompareFiles },
	'compare-branch': { icon: 'compare-changes', title: messages.menuCompareTwo },
	continue: { icon: 'play', title: messages.bannerContinue },
	'copy-link': { icon: 'link', title: messages.menuCopyLink },
	'copy-message': { icon: 'clipboard', title: messages.menuCopyMessage },
	'copy-name': { icon: 'clipboard', title: messages.menuCopyName },
	'create-branch': { icon: 'add', title: messages.branchSubmit },
	'create-tag': { icon: 'tag', title: messages.tagSubmit },
	'delete-branch': { destructive: true, icon: 'trash', title: messages.deleteSubmit },
	'delete-remote-branch': { destructive: true, icon: 'trash', title: messages.deleteSubmit },
	'delete-tag': { destructive: true, icon: 'trash', title: messages.tagDeleteSubmit },
	discard: { destructive: true, icon: 'discard', title: messages.discardSubmit },
	'drop-stash': { destructive: true, icon: 'trash', title: messages.menuDeleteStash },
	edit: { icon: 'checklist', title: messages.menuEdit, word: messages.wordInteractive },
	fetch: { icon: 'git-fetch', title: messages.menuFetch },
	'fetch-prune': { icon: 'git-fetch', title: messages.menuFetch, word: messages.wordPrune },
	forward: { icon: 'arrow-down', title: messages.switchUpdate, word: messages.wordForward },
	merge: { icon: 'git-merge', title: messages.mergeSubmit, word: messages.wordMerge },
	'move-branch': { icon: 'arrow-swap', title: messages.moveSubmit },
	'open-web': { icon: 'link-external', title: messages.webTitle },
	pick: { icon: 'git-cherry-pick', title: messages.menuPickCurrent, word: messages.wordPick },
	'pop-stash': { icon: 'git-stash-pop', title: messages.menuStashPop, word: messages.wordPop },
	positions: { icon: 'history', title: messages.undoPositions, word: messages.wordReflog },
	pull: { icon: 'repo-pull', title: messages.menuPull },
	push: { icon: 'repo-push', title: messages.menuPush },
	'push-tag': { icon: 'repo-push', title: messages.menuPush },
	'push-up-to': { icon: 'repo-push', title: messages.menuPush },
	rebase: { icon: 'git-rebase', title: messages.rebaseSubmit, word: messages.wordRebase },
	remove: { destructive: true, icon: 'remove', title: messages.editDrop, word: messages.wordDrop },
	rename: { icon: 'edit', title: messages.renameSubmit },
	reset: { icon: 'git-reset', title: messages.resetSubmit, word: messages.wordReset },
	revert: { icon: 'git-revert', title: messages.revertSubmit, word: messages.wordRevert },
	reword: { icon: 'edit', title: messages.rewordSubmit },
	'show-changes': { icon: 'source-control', title: messages.menuCommit },
	'show-place': { icon: 'worktree', title: sourceControlMessages.openWorktree },
	'show-tag': { icon: 'info', title: messages.menuTagDetails },
	skip: { icon: 'arrow-right', title: messages.bannerSkip },
	stash: { icon: 'git-stash', title: messages.stashSubmit, word: messages.wordStash },
	switch: { icon: 'git-branch', title: messages.lookSubmit, word: messages.wordCheckout },
	'take-back': { icon: 'history', title: messages.resetTakeBackSubmit, word: messages.wordReset },
	undo: { icon: 'discard', title: messages.undoSubmit },
	update: { icon: 'arrow-down', title: messages.switchUpdate },
	upstream: { icon: 'link', title: messages.menuUpstream, word: messages.wordUpstream },
};
