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
}

/** How each act shows wherever it is offered. */
export const GRAPH_ACT_LOOKS: Readonly<Record<GraphActKind, GraphActLook>> = {
	abort: { icon: 'stop', title: messages.bannerAbort },
	'apply-stash': { icon: 'git-stash-apply', title: messages.menuStashApply },
	'clean-up': { icon: 'clear-all', title: messages.cleanTitle },
	combine: { icon: 'collapse-all', title: messages.combineSubmit },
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
	edit: { icon: 'checklist', title: messages.menuEdit },
	fetch: { icon: 'git-fetch', title: messages.menuFetch },
	'fetch-prune': { icon: 'git-fetch', title: messages.menuFetch },
	forward: { icon: 'arrow-down', title: messages.switchUpdate },
	merge: { icon: 'git-merge', title: messages.mergeSubmit },
	'move-branch': { icon: 'arrow-swap', title: messages.moveSubmit },
	'open-web': { icon: 'link-external', title: messages.webTitle },
	pick: { icon: 'git-cherry-pick', title: messages.menuPickCurrent },
	'pop-stash': { icon: 'git-stash-pop', title: messages.menuStashPop },
	positions: { icon: 'history', title: messages.undoPositions },
	pull: { icon: 'repo-pull', title: messages.menuPull },
	push: { icon: 'repo-push', title: messages.menuPush },
	'push-tag': { icon: 'repo-push', title: messages.menuPush },
	'push-up-to': { icon: 'repo-push', title: messages.menuPush },
	rebase: { icon: 'git-rebase', title: messages.rebaseSubmit },
	remove: { destructive: true, icon: 'remove', title: messages.editDrop },
	rename: { icon: 'edit', title: messages.renameSubmit },
	reset: { icon: 'git-reset', title: messages.resetSubmit },
	revert: { icon: 'git-revert', title: messages.revertSubmit },
	reword: { icon: 'edit', title: messages.rewordSubmit },
	'show-changes': { icon: 'source-control', title: messages.menuCommit },
	'show-place': { icon: 'worktree', title: sourceControlMessages.openWorktree },
	'show-tag': { icon: 'info', title: messages.menuTagDetails },
	skip: { icon: 'arrow-right', title: messages.bannerSkip },
	stash: { icon: 'git-stash', title: messages.stashSubmit },
	switch: { icon: 'git-branch', title: messages.lookSubmit },
	'take-back': { icon: 'history', title: messages.resetTakeBackSubmit },
	undo: { icon: 'discard', title: messages.undoSubmit },
	update: { icon: 'arrow-down', title: messages.switchUpdate },
	upstream: { icon: 'link', title: messages.menuUpstream },
};
