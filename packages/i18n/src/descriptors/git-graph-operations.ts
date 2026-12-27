import { defineMessages } from 'react-intl';

import { enUSGitGraphOperationsMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSGitGraphOperationsMessages);

/** What can be done to a repository from its graph: menus, dialogs, notices and the banner. */
export const gitGraphOperationsMessages = defineMessages({
	abortSubmit: message(
		'gitGraphOperations.abort.submit',
		'Button that gives up a merge, rebase, cherry-pick or revert that stopped half-way.',
	),
	abortSummary: message(
		'gitGraphOperations.abort.summary',
		'What giving up an operation in progress does.',
	),
	abortTitle: message(
		'gitGraphOperations.abort.title',
		'Title of the dialog that asks before an operation in progress is given up.',
	),
	activity: message('gitGraphOperations.activity', 'What Git does for the graph right now.'),
	asideConflicts: message(
		'gitGraphOperations.aside.conflicts',
		'On a card, after Git set uncommitted changes aside for a change of the branch and they did not fit back in. {done} says what was done, or is none. A button shows the conflicts.',
	),
	autostashHint: message(
		'gitGraphOperations.autostash.hint',
		'Below the checkbox that sets uncommitted changes aside during a merge.',
	),
	autostashLabel: message(
		'gitGraphOperations.autostash.label',
		'Checkbox of the merge dialog, on when there are uncommitted changes; Git’s --autostash.',
	),
	autostashNote: message(
		'gitGraphOperations.autostash.note',
		'Said in a dialog where Git has to put uncommitted changes aside while it works.',
	),
	bannerAbort: message(
		'gitGraphOperations.banner.abort',
		'Button in the banner of an operation in progress; a dialog asks first.',
	),
	bannerConflicts: message(
		'gitGraphOperations.banner.conflicts',
		'In the banner of an operation that stopped at conflicts.',
	),
	bannerContinue: message(
		'gitGraphOperations.banner.continue',
		'Button in the banner that goes on with the operation once the conflicts are resolved.',
	),
	bannerLeft: message(
		'gitGraphOperations.banner.left',
		'Why Continue did not go on with an operation that stopped at conflicts; a button shows them. {files} names one or two files.',
	),
	bannerOpen: message(
		'gitGraphOperations.banner.open',
		'Button in the banner that shows the files with conflicts in Source Control.',
	),
	bannerPlain: message(
		'gitGraphOperations.banner.plain',
		'Banner for an operation started elsewhere, whose commits and branches are not known; no full stop.',
	),
	bannerReady: message(
		'gitGraphOperations.banner.ready',
		'In the banner once no file has conflicts any more.',
	),
	bannerRewriting: message(
		'gitGraphOperations.banner.rewriting',
		'Banner while earlier commits are changed; no full stop.',
	),
	bannerSkip: message(
		'gitGraphOperations.banner.skip',
		'Button in the banner that goes on without the commit the operation stopped at.',
	),
	bannerTitle: message(
		'gitGraphOperations.banner.title',
		'Banner of an operation in progress. {name} is a branch, a commit’s message in quotation marks, or a number of commits; it brings the spaces it needs in Chinese. No full stop.',
	),
	blockedAlong: message(
		'gitGraphOperations.blocked.along',
		'Way to switch although uncommitted changes are in the way: they are there again after the switch.',
	),
	blockedAlongDetail: message(
		'gitGraphOperations.blocked.alongDetail',
		'What taking uncommitted changes along means.',
	),
	blockedLeave: message(
		'gitGraphOperations.blocked.leave',
		'Way to switch although uncommitted changes are in the way: they stay behind in a stash.',
	),
	blockedLeaveDetail: message(
		'gitGraphOperations.blocked.leaveDetail',
		'What leaving uncommitted changes in a stash means.',
	),
	blockedSummary: message(
		'gitGraphOperations.blocked.summary',
		'Above the files with uncommitted changes that keep Git from switching. {name} brings the spaces it needs in Chinese.',
	),
	blockedTitle: message(
		'gitGraphOperations.blocked.title',
		'Title of the dialog shown when Git refuses to switch because of uncommitted changes.',
	),
	branchCarries: message(
		'gitGraphOperations.branch.carries',
		'Below “Switch to it” while there are uncommitted changes.',
	),
	branchSubmit: message('gitGraphOperations.branch.submit', 'Button that creates a branch.'),
	branchSwitch: message(
		'gitGraphOperations.branch.switch',
		'Checkbox: whether the new branch is checked out at once.',
	),
	branchTitle: message(
		'gitGraphOperations.branch.title',
		'Title of the dialog. {name} is a branch, a tag or a commit’s message in quotation marks; it brings the spaces it needs in Chinese.',
	),
	category: message('gitGraphOperations.category', 'Name of the group these actions belong to.'),
	cleanAll: message(
		'gitGraphOperations.clean.all',
		'Label of the box that checks every branch in the list of the dialog that deletes many; {count} is two or more.',
	),
	cleanContent: message(
		'gitGraphOperations.clean.content',
		'Below a branch in the list: its commits are not in the main branch, but the same content is, as after a squash merge.',
	),
	cleanDone: message(
		'gitGraphOperations.clean.done',
		'Notice after branches were deleted at once, with an Undo button.',
	),
	cleanFetch: message(
		'gitGraphOperations.clean.fetch',
		'Button beside the one that deletes branches: gets what was merged on the remote, then shows the list again.',
	),
	cleanGone: message(
		'gitGraphOperations.clean.gone',
		'Below a branch in the list: the remote branch it followed was deleted, and no other branch has its latest commits.',
	),
	cleanHeld: message(
		'gitGraphOperations.clean.held',
		'Below a branch in the list: several others have all of its commits together.',
	),
	cleanKept: message(
		'gitGraphOperations.clean.kept',
		'Below a branch in the list that is not merged, while another one, such as its remote branch, has all of its commits.',
	),
	cleanList: message(
		'gitGraphOperations.clean.list',
		'Name of the list for screen readers; what is checked goes.',
	),
	cleanLost: message(
		'gitGraphOperations.clean.lost',
		'Below a checked branch in the list whose commits no other branch has; {name} is the subject of one.',
	),
	cleanMerged: message(
		'gitGraphOperations.clean.merged',
		'Below a branch in the list: another one, mostly the main branch, has all of its commits.',
	),
	cleanOnly: message(
		'gitGraphOperations.clean.only',
		'Below a branch in the list: no other branch has its latest commits.',
	),
	cleanReading: message(
		'gitGraphOperations.clean.reading',
		'Below a branch in the list while it is found out whether the main branch has the same content.',
	),
	cleanSubmit: message(
		'gitGraphOperations.clean.submit',
		'Button that deletes the checked branches, which loses nothing.',
	),
	cleanSubmitLost: message(
		'gitGraphOperations.clean.submitLost',
		'Button that deletes the checked branches, along with commits that no other branch has.',
	),
	cleanSummary: message(
		'gitGraphOperations.clean.summary',
		'What is checked at first in the list of branches to delete.',
	),
	cleanTitle: message(
		'gitGraphOperations.clean.title',
		'Title of the dialog that deletes many branches at once.',
	),
	combineDone: message(
		'gitGraphOperations.combine.done',
		'Notice after commits were squashed, with an Undo button.',
	),
	combineMessage: message(
		'gitGraphOperations.combine.message',
		'Label of the text field with the combined message.',
	),
	combineSubmit: message(
		'gitGraphOperations.combine.submit',
		'Button that makes one commit of several.',
	),
	combineTitle: message(
		'gitGraphOperations.combine.title',
		'Title of the dialog that squashes commits.',
	),
	commitName: message(
		'gitGraphOperations.commit.name',
		'How a commit or a stash is named in a sentence: the first line of its message in the language’s quotation marks.',
	),
	commitSeveral: message(
		'gitGraphOperations.commit.several',
		'Stands for several commits where a single one would be named, as in “Copying 3 commits onto main”.',
	),
	commitStagedHint: message(
		'gitGraphOperations.commit.stagedHint',
		'Below “Commit right away” while it is off.',
	),
	commitStraightAway: message(
		'gitGraphOperations.commit.straightAway',
		'Checkbox when copying commits or undoing their changes: whether each becomes a commit at once.',
	),
	deleteContent: message(
		'gitGraphOperations.delete.content',
		'Said before deleting a branch whose commits are in no other branch while the main branch has the same content.',
	),
	deleteDone: message(
		'gitGraphOperations.delete.done',
		'Notice after a branch was deleted, with an Undo button; {name} can be two names, the branch and its remote one.',
	),
	deleteHeld: message(
		'gitGraphOperations.delete.held',
		'Said before deleting a branch that loses nothing, when no single branch has all of its commits.',
	),
	deleteLost: message(
		'gitGraphOperations.delete.lost',
		'Above the list of commits that deleting a branch or tag loses.',
	),
	deleteMerged: message(
		'gitGraphOperations.delete.merged',
		'Said before deleting a branch that loses nothing; {other} is a branch or tag.',
	),
	deleteRemote: message(
		'gitGraphOperations.delete.remote',
		'Checkbox when deleting a branch: its remote branch, such as origin/x, goes too.',
	),
	deleteRemoteHint: message(
		'gitGraphOperations.delete.remoteHint',
		'What deleting a branch or tag on the remote means.',
	),
	deleteSubmit: message('gitGraphOperations.delete.submit', 'Button that deletes a branch.'),
	deleteTitle: message(
		'gitGraphOperations.delete.title',
		'Title of the dialog that deletes a branch.',
	),
	dialogCancel: message(
		'gitGraphOperations.dialog.cancel',
		'Closes a dialog without doing anything.',
	),
	dialogChanged: message(
		'gitGraphOperations.dialog.changed',
		'In an open dialog after another branch was checked out elsewhere.',
	),
	dialogChangedDetached: message(
		'gitGraphOperations.dialog.changedDetached',
		'In an open dialog after a commit was checked out elsewhere without a branch.',
	),
	dialogClose: message(
		'gitGraphOperations.dialog.close',
		'Accessible name of a dialog’s close button.',
	),
	dialogCommand: message(
		'gitGraphOperations.dialog.command',
		'Accessible name of the line at the end of a dialog that shows the command it stands for.',
	),
	dialogCommits: message(
		'gitGraphOperations.dialog.commits',
		'Above the commits a dialog is about.',
	),
	dialogCopied: message(
		'gitGraphOperations.dialog.copied',
		'Shown for a moment after the Git command was copied.',
	),
	dialogCopyCommand: message(
		'gitGraphOperations.dialog.copyCommand',
		'Button beside the Git command of a dialog.',
	),
	dialogGone: message(
		'gitGraphOperations.dialog.gone',
		'In an open dialog after the branch, tag or stash it is about was removed elsewhere.',
	),
	dialogHow: message(
		'gitGraphOperations.dialog.how',
		'Accessible name of the choice between two or three ways to do what the dialog is about.',
	),
	dialogLabel: message('gitGraphOperations.dialog.label', 'Label of a field that can stay empty.'),
	dialogMessage: message(
		'gitGraphOperations.dialog.message',
		'Label of the field for the message of a commit, a tag or a stash.',
	),
	dialogMore: message(
		'gitGraphOperations.dialog.more',
		'Below a list of commits or files that names only the first ones.',
	),
	dialogName: message(
		'gitGraphOperations.dialog.name',
		'Label of the field for the name of a branch or tag.',
	),
	dialogReading: message(
		'gitGraphOperations.dialog.reading',
		'Shown while a dialog reads what it is about to say.',
	),
	discardBoth: message(
		'gitGraphOperations.discard.both',
		'Above the files whose uncommitted changes are thrown away: {count} changed ones and {news} that Git does not follow yet.',
	),
	discardChanged: message(
		'gitGraphOperations.discard.changed',
		'Above the files whose uncommitted changes are thrown away.',
	),
	discardDone: message(
		'gitGraphOperations.discard.done',
		'Notice after all uncommitted changes were thrown away, with an Undo button.',
	),
	discardNew: message(
		'gitGraphOperations.discard.new',
		'Above the files that are deleted as uncommitted changes are thrown away; Git does not follow them yet.',
	),
	discardOnlyNew: message(
		'gitGraphOperations.discard.onlyNew',
		'In the dialog that throws uncommitted changes away, above a checkbox to delete new files.',
	),
	discardSubmit: message(
		'gitGraphOperations.discard.submit',
		'Button that throws the uncommitted changes away.',
	),
	discardTitle: message(
		'gitGraphOperations.discard.title',
		'Title of the dialog, and the name of the stash that brings the changes back on Undo.',
	),
	discardUnread: message(
		'gitGraphOperations.discard.unread',
		'In the dialog that throws uncommitted changes away, when the files could not be listed.',
	),
	discardUntracked: message(
		'gitGraphOperations.discard.untracked',
		'Checkbox: whether files Git does not follow yet are deleted too.',
	),
	dropBack: message(
		'gitGraphOperations.drop.back',
		'Row of the menu after a branch was dropped on an earlier commit of its own. {name} and {onto} bring the spaces they need in Chinese, as in all rows of this menu.',
	),
	dropCompare: message(
		'gitGraphOperations.drop.compare',
		'Row of the menu after a branch, tag or commit was dropped on another.',
	),
	dropForward: message(
		'gitGraphOperations.drop.forward',
		'Row of the menu after a drop, where the branch {name} only lacks commits that {onto} has.',
	),
	dropMerge: message(
		'gitGraphOperations.drop.merge',
		'Row of the menu after a branch or tag was dropped on a branch.',
	),
	dropMove: message(
		'gitGraphOperations.drop.move',
		'Row of the menu after a branch was dropped on a commit it was not made on.',
	),
	dropPick: message(
		'gitGraphOperations.drop.pick',
		'Row of the menu after commits were dropped on a branch (cherry-pick). {name} is the subject of a single one.',
	),
	dropPull: message(
		'gitGraphOperations.drop.pull',
		'Row of the menu after a remote branch was dropped on the branch that follows it. {asks} is true where a dialog opens first.',
	),
	dropPush: message(
		'gitGraphOperations.drop.push',
		'Row of the menu after a branch was dropped on its remote branch. {asks} is true where a dialog opens first.',
	),
	dropRebase: message(
		'gitGraphOperations.drop.rebase',
		'Row of the menu after a branch was dropped on something it is apart from (rebase).',
	),
	dropUpdate: message(
		'gitGraphOperations.drop.update',
		'Row of the menu after a remote branch was dropped on a branch that follows it and is not checked out.',
	),
	editAction: message(
		'gitGraphOperations.edit.action',
		'Accessible name of the choice beside one commit of the list being edited. {name} is its message in quotation marks.',
	),
	editDone: message(
		'gitGraphOperations.edit.done',
		'Notice after commits were edited, with an Undo button.',
	),
	editDrop: message(
		'gitGraphOperations.edit.drop',
		'Choice for a commit in the list being edited: it goes, with what it changed.',
	),
	editFixup: message(
		'gitGraphOperations.edit.fixup',
		'Choice for a commit in the list being edited: it becomes part of the one below, whose message stays.',
	),
	editKeep: message(
		'gitGraphOperations.edit.keep',
		'Choice for a commit in the list being edited: it stays as it is.',
	),
	editMove: message(
		'gitGraphOperations.edit.move',
		'Accessible name of the handle of a commit in the list being edited; the arrow keys move it.',
	),
	editNoneBelow: message(
		'gitGraphOperations.edit.noneBelow',
		'Beside the lowest commit of the list while it is set to be combined with the one below.',
	),
	editNoneLeft: message(
		'gitGraphOperations.edit.noneLeft',
		'In the list being edited while every commit is set to be removed.',
	),
	editReword: message(
		'gitGraphOperations.edit.reword',
		'Choice for a commit in the list being edited: it gets another message.',
	),
	editSquash: message(
		'gitGraphOperations.edit.squash',
		'Choice for a commit in the list being edited: it and the one below become one, with both messages.',
	),
	editSubmit: message(
		'gitGraphOperations.edit.submit',
		'Button that changes the commits as the list says.',
	),
	editSummary: message(
		'gitGraphOperations.edit.summary',
		'Above the list of commits being edited.',
	),
	editTitle: message(
		'gitGraphOperations.edit.title',
		'Title of the dialog that reorders, combines, rewords and removes commits.',
	),
	failureBehind: message(
		'gitGraphOperations.failure.behind',
		'Why a push was refused; a button offers to get them.',
	),
	failureCopy: message(
		'gitGraphOperations.failure.copy',
		'Notice when nothing could be put on the clipboard.',
	),
	failureDirty: message(
		'gitGraphOperations.failure.dirty',
		'Why Git refused something; a button offers to stash the changes. {files} names one or two files.',
	),
	failureLong: message(
		'gitGraphOperations.failure.long',
		'On a card, when a change of the repository names too many commits or has too long a message.',
	),
	failureNothingToCopy: message(
		'gitGraphOperations.failure.nothingToCopy',
		'Notice when commits were to be copied whose changes the branch has already.',
	),
	failureNothingToUndo: message(
		'gitGraphOperations.failure.nothingToUndo',
		'Notice when commits were to be reverted whose changes the branch does not have any more.',
	),
	failureNoUpstream: message(
		'gitGraphOperations.failure.noUpstream',
		'Why a pull is not possible; a button offers to choose or publish a remote branch.',
	),
	failureOperation: message('gitGraphOperations.failure.operation', 'Why Git refused something.'),
	failureOwn: message(
		'gitGraphOperations.failure.own',
		'Why a branch that is not checked out could not be updated from its remote branch; a button switches to it.',
	),
	failureRemoteMoved: message(
		'gitGraphOperations.failure.remoteMoved',
		'Why a force push or a deletion on the remote was refused; a button fetches.',
	),
	failureStale: message(
		'gitGraphOperations.failure.stale',
		'Notice when the branch was changed elsewhere between the dialog and its answer.',
	),
	keptAll: message(
		'gitGraphOperations.kept.all',
		'Below commits that leave a branch: another branch or tag, {name}, has them all.',
	),
	keptLost: message(
		'gitGraphOperations.kept.lost',
		'Below commits that leave a branch and that nothing else has. The names in quotation marks are the notice’s button and the branch’s menu item.',
	),
	keptOthers: message(
		'gitGraphOperations.kept.others',
		'Below commits that leave a branch: several others have them together.',
	),
	keptSome: message(
		'gitGraphOperations.kept.some',
		'As the message for commits nothing else has, for only some of those listed above it. {name} is the one there is and brings the spaces it needs in Chinese.',
	),
	lookBranch: message(
		'gitGraphOperations.look.branch',
		'Way to switch to a commit: a new branch starts there.',
	),
	lookBranchDetail: message(
		'gitGraphOperations.look.branchDetail',
		'What working on from a commit does.',
	),
	lookBranchSubmit: message(
		'gitGraphOperations.look.branchSubmit',
		'Button that creates a branch at a commit and checks it out.',
	),
	lookOnly: message(
		'gitGraphOperations.look.only',
		'Way to switch to a commit without a branch (detached HEAD).',
	),
	lookOnlyDetail: message(
		'gitGraphOperations.look.onlyDetail',
		'What switching to a commit without a branch means.',
	),
	lookSubmit: message('gitGraphOperations.look.submit', 'Button that checks something out.'),
	lookTitle: message(
		'gitGraphOperations.look.title',
		'Title of the dialog for a commit or tag. {name} brings the spaces it needs in Chinese.',
	),
	menuBranchFrom: message('gitGraphOperations.menu.branchFrom', 'Menu item of a branch or tag.'),
	menuBranchHere: message('gitGraphOperations.menu.branchHere', 'Menu item of a commit.'),
	menuChange: message(
		'gitGraphOperations.menu.change',
		'Menu item of a commit that opens a submenu: its message, combining, removing.',
	),
	menuClean: message(
		'gitGraphOperations.menu.clean',
		'Menu item for all local branches: opens a list of them in which the finished ones are checked for deletion.',
	),
	menuCombine: message(
		'gitGraphOperations.menu.combine',
		'Menu item that squashes a commit into the one before it, which the graph shows below.',
	),
	menuCombineMany: message(
		'gitGraphOperations.menu.combineMany',
		'Menu item of several selected commits.',
	),
	menuCommit: message(
		'gitGraphOperations.menu.commit',
		'Menu item of the uncommitted changes that shows Source Control.',
	),
	menuCompareFiles: message(
		'gitGraphOperations.menu.compareFiles',
		'Menu item of a commit: what differs from the files as they are now.',
	),
	menuCompareTwo: message(
		'gitGraphOperations.menu.compareTwo',
		'Menu item of two selected commits.',
	),
	menuCompareWith: message(
		'gitGraphOperations.menu.compareWith',
		'Menu item of a branch or tag: what differs from the current branch.',
	),
	menuCopyHash: message(
		'gitGraphOperations.menu.copyHash',
		'Menu item that copies the full hash of one or several commits.',
	),
	menuCopyLink: message(
		'gitGraphOperations.menu.copyLink',
		'Menu item that copies the address of a commit’s page on GitHub, GitLab or a similar site.',
	),
	menuCopyMessage: message(
		'gitGraphOperations.menu.copyMessage',
		'Menu item that copies a commit’s whole message.',
	),
	menuCopyName: message(
		'gitGraphOperations.menu.copyName',
		'Menu item that copies the name of a branch or tag.',
	),
	menuCopyPath: message(
		'gitGraphOperations.menu.copyPath',
		'Menu item that copies the folder of a worktree.',
	),
	menuDelete: message('gitGraphOperations.menu.delete', 'Menu item of a branch or tag.'),
	menuDeleteRemote: message(
		'gitGraphOperations.menu.deleteRemote',
		'Menu item of a remote branch.',
	),
	menuDeleteStash: message(
		'gitGraphOperations.menu.deleteStash',
		'Menu item of a stash; it can be undone, so nothing asks first.',
	),
	menuDiscard: message('gitGraphOperations.menu.discard', 'Menu item of the uncommitted changes.'),
	menuEdit: message(
		'gitGraphOperations.menu.edit',
		'Menu item of a commit: opens the list of commits from the branch’s latest one down to it, to reorder, combine, reword and remove them.',
	),
	menuFetch: message(
		'gitGraphOperations.menu.fetch',
		'Button that gets what is new on the remotes without changing any branch here.',
	),
	menuLook: message(
		'gitGraphOperations.menu.look',
		'Menu item of a commit; a dialog offers to look around or to start a branch.',
	),
	menuLookAt: message(
		'gitGraphOperations.menu.lookAt',
		'Menu item of a tag; a dialog offers to look around or to start a branch.',
	),
	menuMerge: message(
		'gitGraphOperations.menu.merge',
		'Menu item: brings what is right-clicked into the current branch.',
	),
	menuMore: message(
		'gitGraphOperations.menu.more',
		'Menu item of a commit, a branch or a tag that opens a submenu with what few people use; the last row before Delete.',
	),
	menuMoveOther: message(
		'gitGraphOperations.menu.moveOther',
		'Menu item of a commit: a branch that is not checked out moves there.',
	),
	menuPick: message(
		'gitGraphOperations.menu.pick',
		'Menu item of a commit in another branch; Git’s cherry-pick.',
	),
	menuPickCurrent: message(
		'gitGraphOperations.menu.pickCurrent',
		'The same menu item while no branch is checked out, so that it cannot run.',
	),
	menuPickMany: message(
		'gitGraphOperations.menu.pickMany',
		'Menu item of several selected commits; Git’s cherry-pick.',
	),
	menuPositions: message(
		'gitGraphOperations.menu.positions',
		'Menu item of a branch: opens the list of places it was at, to get back what a reset or a rebase took away.',
	),
	menuPrune: message(
		'gitGraphOperations.menu.prune',
		'Menu item for all branches (fetch --prune): gets what is new, and remote branches that no longer exist go from the list; local ones stay. It has room for about 30 letters.',
	),
	menuPublish: message(
		'gitGraphOperations.menu.publish',
		'Menu item of a branch that no remote has yet.',
	),
	menuPull: message('gitGraphOperations.menu.pull', 'Menu item of the current branch.'),
	menuPullInto: message(
		'gitGraphOperations.menu.pullInto',
		'Menu item of the remote branch that the current branch follows: pulls it into that branch, which {branch} names.',
	),
	menuPush: message('gitGraphOperations.menu.push', 'Menu item of a branch.'),
	menuPushTag: message('gitGraphOperations.menu.pushTag', 'Menu item of a tag.'),
	menuPushTagTo: message(
		'gitGraphOperations.menu.pushTagTo',
		'Menu item of a tag in a repository with several remotes; it opens one row for each remote, by its name.',
	),
	menuPushUpTo: message(
		'gitGraphOperations.menu.pushUpTo',
		'Menu item of an unpushed commit of the current branch: pushes it and those before it, but none after it.',
	),
	menuRebase: message(
		'gitGraphOperations.menu.rebase',
		'Menu item of a branch or commit: the current branch’s own commits are made again after it; Git’s rebase.',
	),
	menuRemove: message(
		'gitGraphOperations.menu.remove',
		'Menu item of commits of the current branch, which go with what they changed.',
	),
	menuRename: message('gitGraphOperations.menu.rename', 'Menu item of a branch.'),
	menuReset: message(
		'gitGraphOperations.menu.reset',
		'Menu item of a commit the current branch is not at, or of a remote branch: the current branch moves there; Git’s reset.',
	),
	menuRevert: message(
		'gitGraphOperations.menu.revert',
		'Menu item of commits: adds commits that take back what they changed; Git’s revert.',
	),
	menuReword: message('gitGraphOperations.menu.reword', 'Menu item of a commit.'),
	menuShowWorkspace: message(
		'gitGraphOperations.menu.showWorkspace',
		'Menu item of a branch or worktree that is open in another Workspace; it shows that Workspace.',
	),
	menuStash: message(
		'gitGraphOperations.menu.stash',
		'Menu item of the uncommitted changes, and button where they are in the way of something.',
	),
	menuStashApply: message('gitGraphOperations.menu.stashApply', 'Menu item of a stash.'),
	menuStashBranch: message('gitGraphOperations.menu.stashBranch', 'Menu item of a stash.'),
	menuStashPop: message(
		'gitGraphOperations.menu.stashPop',
		'Menu item of a stash; Git’s stash pop.',
	),
	menuSwitch: message(
		'gitGraphOperations.menu.switch',
		'Menu item of a branch, and button that switches to an existing branch; it is checked out.',
	),
	menuTagDetails: message(
		'gitGraphOperations.menu.tagDetails',
		'Menu item of a tag with a message: goes to its commit, where the details show what the tag says and who made it.',
	),
	menuTagHere: message('gitGraphOperations.menu.tagHere', 'Menu item of a commit.'),
	menuTakeBack: message(
		'gitGraphOperations.menu.takeBack',
		'Menu item of the current branch’s latest commit: it goes while its changes stay in the files; the name Source Control has for it.',
	),
	menuUpdate: message(
		'gitGraphOperations.menu.update',
		'Menu item of a branch that is not checked out: moves it forward to its remote branch.',
	),
	menuUpdateLocal: message(
		'gitGraphOperations.menu.updateLocal',
		'Menu item of a remote branch that a local branch follows which is not checked out: brings the local branch {local} up to it without switching.',
	),
	menuUpstream: message(
		'gitGraphOperations.menu.upstream',
		'Menu item of a branch: which remote branch pull and push use; Git’s upstream.',
	),
	menuWeb: message(
		'gitGraphOperations.menu.web',
		'Menu item that opens the page of a commit, branch or tag; {site} is GitHub, GitLab or a similar site.',
	),
	mergeAlways: message(
		'gitGraphOperations.merge.always',
		'Checkbox for a branch that could just move forward.',
	),
	mergeAlwaysHint: message(
		'gitGraphOperations.merge.alwaysHint',
		'Below the checkbox that always creates a merge commit.',
	),
	mergeDone: message(
		'gitGraphOperations.merge.done',
		'Notice after a merge, with an Undo button. {name} brings the spaces it needs in Chinese.',
	),
	mergeForward: message(
		'gitGraphOperations.merge.forward',
		'What a merge does when the branch has nothing the other lacks. {name} brings the spaces it needs in Chinese.',
	),
	mergeMessage: message(
		'gitGraphOperations.merge.message',
		'Label of the text field when a branch is merged as one single commit.',
	),
	mergeSubmit: message('gitGraphOperations.merge.submit', 'Button that merges.'),
	mergeSummary: message('gitGraphOperations.merge.summary', 'What a merge does, in one sentence.'),
	mergeTitle: message(
		'gitGraphOperations.merge.title',
		'Title of the dialog. {name} brings the spaces it needs in Chinese.',
	),
	mergeWayMerge: message('gitGraphOperations.merge.wayMerge', 'The usual way to merge.'),
	mergeWayMergeDetail: message(
		'gitGraphOperations.merge.wayMergeDetail',
		'What the usual way to merge does.',
	),
	mergeWaySquash: message(
		'gitGraphOperations.merge.waySquash',
		'Way to merge that puts everything in one new commit; Git’s squash.',
	),
	mergeWaySquashDetail: message(
		'gitGraphOperations.merge.waySquashDetail',
		'What merging as one single commit does. {name} brings the spaces it needs in Chinese.',
	),
	mergeWayStage: message('gitGraphOperations.merge.wayStage', 'Way to merge that does not commit.'),
	mergeWayStageDetail: message(
		'gitGraphOperations.merge.wayStageDetail',
		'What merging without a commit does.',
	),
	messageEmpty: message(
		'gitGraphOperations.message.empty',
		'Below an empty message field, once the person goes on without one.',
	),
	messageLong: message('gitGraphOperations.message.long', 'Below a message field.'),
	messageLongTogether: message(
		'gitGraphOperations.message.longTogether',
		'Beside each new message in the list of commits that are edited, when there is too much text for one go.',
	),
	moveBranch: message('gitGraphOperations.move.branch', 'Label of the choice which branch moves.'),
	moveDone: message(
		'gitGraphOperations.move.done',
		'Notice after a branch was moved, with an Undo button. {name} brings the spaces it needs in Chinese.',
	),
	moveSubmit: message(
		'gitGraphOperations.move.submit',
		'Button that moves a branch to another commit.',
	),
	moveTitle: message(
		'gitGraphOperations.move.title',
		'Title of the dialog. {name} brings the spaces it needs in Chinese.',
	),
	nameBecomes: message(
		'gitGraphOperations.name.becomes',
		'Below a name field when Git cannot have the name as typed.',
	),
	nameBeside: message(
		'gitGraphOperations.name.beside',
		'Below a name field: a branch a/b cannot exist beside a branch a.',
	),
	nameEmpty: message(
		'gitGraphOperations.name.empty',
		'Below an empty name field, once the person goes on without one.',
	),
	nameExists: message('gitGraphOperations.name.exists', 'Below a name field.'),
	pickDone: message(
		'gitGraphOperations.pick.done',
		'Notice after a cherry-pick, with an Undo button. {name} is the commit’s message in quotation marks.',
	),
	pickOrigin: message(
		'gitGraphOperations.pick.origin',
		'Checkbox: Git’s -x, which adds “cherry picked from commit …” to the message.',
	),
	pickPause: message('gitGraphOperations.pick.pause', 'Below the commits that are copied.'),
	pickSide: message(
		'gitGraphOperations.pick.side',
		'Question above the two sides of a merge commit.',
	),
	pickSubmit: message(
		'gitGraphOperations.pick.submit',
		'Button that cherry-picks commits onto the current branch.',
	),
	pickSummary: message('gitGraphOperations.pick.summary', 'What copying commits does.'),
	pickTitle: message(
		'gitGraphOperations.pick.title',
		'Title of the dialog. {name} is the commit’s message in quotation marks.',
	),
	positionAmend: message(
		'gitGraphOperations.position.amend',
		'What moved a branch, in the list of its earlier positions: a commit was amended.',
	),
	positionCommit: message(
		'gitGraphOperations.position.commit',
		'What moved a branch, in the list of its earlier positions.',
	),
	positionCreate: message(
		'gitGraphOperations.position.create',
		'The first entry in the list of a branch’s earlier positions.',
	),
	positionFetch: message(
		'gitGraphOperations.position.fetch',
		'What moved a branch, in the list of its earlier positions.',
	),
	positionMerge: message(
		'gitGraphOperations.position.merge',
		'What moved a branch, in the list of its earlier positions; {name} is a branch.',
	),
	positionNow: message(
		'gitGraphOperations.position.now',
		'Marks the entry of the list of earlier positions where the branch is now.',
	),
	positionPick: message(
		'gitGraphOperations.position.pick',
		'What moved a branch, in the list of its earlier positions: a cherry-pick.',
	),
	positionPull: message(
		'gitGraphOperations.position.pull',
		'What moved a branch, in the list of its earlier positions.',
	),
	positionRebase: message(
		'gitGraphOperations.position.rebase',
		'What moved a branch, in the list of its earlier positions.',
	),
	positionRename: message(
		'gitGraphOperations.position.rename',
		'Entry in the list of a branch’s earlier positions.',
	),
	positionReset: message(
		'gitGraphOperations.position.reset',
		'What moved a branch, in the list of its earlier positions: a reset.',
	),
	positionRevert: message(
		'gitGraphOperations.position.revert',
		'What moved a branch, in the list of its earlier positions: a revert.',
	),
	positionsBack: message(
		'gitGraphOperations.positions.back',
		'Button that moves the branch to the earlier position chosen.',
	),
	positionsBranchName: message(
		'gitGraphOperations.positions.branchName',
		'Label of the field for a branch created at an earlier position.',
	),
	positionsEmpty: message(
		'gitGraphOperations.positions.empty',
		'Shown instead of the list of earlier positions.',
	),
	positionsField: message(
		'gitGraphOperations.positions.field',
		'Accessible name of the list of places a branch was at.',
	),
	positionsGone: message(
		'gitGraphOperations.positions.gone',
		'Stands for the message of a commit in the list of earlier positions that no longer exists.',
	),
	positionsSubmit: message(
		'gitGraphOperations.positions.submit',
		'Button that creates a branch at the earlier position chosen, the safe way to get commits back.',
	),
	positionsSummary: message(
		'gitGraphOperations.positions.summary',
		'Above the list of earlier positions of a branch.',
	),
	positionsTitle: message(
		'gitGraphOperations.positions.title',
		'Title of the dialog that lists where a branch was; Git’s reflog.',
	),
	previewBusy: message(
		'gitGraphOperations.preview.busy',
		'In a dialog while Git tries out whether a merge conflicts.',
	),
	previewClean: message('gitGraphOperations.preview.clean', 'In a dialog after Git tried it out.'),
	previewConflicts: message(
		'gitGraphOperations.preview.conflicts',
		'Above the files that conflict, before the act is started.',
	),
	previewFailed: message(
		'gitGraphOperations.preview.failed',
		'In a dialog when Git could not say beforehand.',
	),
	previewProbably: message(
		'gitGraphOperations.preview.probably',
		'Above the files that a rebase, or removing a commit, will probably make conflict.',
	),
	previewProbablyClean: message(
		'gitGraphOperations.preview.probablyClean',
		'In the dialog of a rebase, which cannot be tried out beforehand.',
	),
	previewUnsupported: message(
		'gitGraphOperations.preview.unsupported',
		'In a dialog when the repository’s machine has a Git before 2.38.',
	),
	publishAdds: message(
		'gitGraphOperations.publish.adds',
		'Below the name when the remote has a branch of this name that the commits follow on.',
	),
	publishName: message(
		'gitGraphOperations.publish.name',
		'Label of the field for the branch’s name on the remote.',
	),
	publishOther: message(
		'gitGraphOperations.publish.other',
		'Below the name when the remote has another branch of this name.',
	),
	publishRemote: message(
		'gitGraphOperations.publish.remote',
		'Label of the choice between several remotes.',
	),
	publishSubmit: message(
		'gitGraphOperations.publish.submit',
		'Button that pushes a branch for the first time.',
	),
	publishSummary: message('gitGraphOperations.publish.summary', 'What publishing a branch does.'),
	publishTitle: message('gitGraphOperations.publish.title', 'Title of the dialog.'),
	pullBrought: message(
		'gitGraphOperations.pull.brought',
		'Above the commits that a pull brings in from the remote branch.',
	),
	pullDone: message(
		'gitGraphOperations.pull.done',
		'Notice after a pull that merged others’ commits with the person’s own, with an Undo button.',
	),
	pullMergeDetail: message(
		'gitGraphOperations.pull.mergeDetail',
		'What pulling with a merge does, beside the other way that makes the person’s own commits again.',
	),
	pullRebase: message(
		'gitGraphOperations.pull.rebase',
		'Way to pull that makes the person’s own commits again after those of the remote branch.',
	),
	pullRebaseDetail: message(
		'gitGraphOperations.pull.rebaseDetail',
		'What pulling with a rebase does.',
	),
	pullSubmit: message('gitGraphOperations.pull.submit', 'Button that pulls in the way chosen.'),
	pullSummary: message(
		'gitGraphOperations.pull.summary',
		'Why a pull has to ask: the remote branch and the one checked out both have commits of their own.',
	),
	pullTitle: message(
		'gitGraphOperations.pull.title',
		'Title of the dialog that asks how a pull brings the two branches together.',
	),
	pushForce: message('gitGraphOperations.push.force', 'Button that overwrites the remote branch.'),
	pushForced: message(
		'gitGraphOperations.push.forced',
		'Notice after a force push, with an Undo button.',
	),
	pushNothing: message('gitGraphOperations.push.nothing', 'Notice when there is nothing to push.'),
	pushPull: message(
		'gitGraphOperations.push.pull',
		'Button on the notice that the remote branch has commits the branch lacks.',
	),
	pushPullAnyway: message(
		'gitGraphOperations.push.pullAnyway',
		'Button beside Force Push when the remote branch only has earlier versions of the same commits.',
	),
	pushPullFirst: message(
		'gitGraphOperations.push.pullFirst',
		'Button that gets the remote branch’s commits instead of overwriting them.',
	),
	pushRewrittenSummary: message(
		'gitGraphOperations.push.rewrittenSummary',
		'What pulling and force pushing do after a rebase or an edit of pushed commits.',
	),
	pushRewrittenTitle: message(
		'gitGraphOperations.push.rewrittenTitle',
		'Title of the dialog after a rebase or an edit of pushed commits.',
	),
	pushSummary: message(
		'gitGraphOperations.push.summary',
		'What to do about commits of others on the remote branch.',
	),
	pushSwitchFirst: message(
		'gitGraphOperations.push.switchFirst',
		'Button when a branch that is not checked out needs a pull first.',
	),
	pushSwitchSummary: message(
		'gitGraphOperations.push.switchSummary',
		'As the message for the current branch, for one that is not checked out.',
	),
	pushTitle: message(
		'gitGraphOperations.push.title',
		'Title of the dialog when a push would overwrite commits.',
	),
	rebaseDone: message(
		'gitGraphOperations.rebase.done',
		'Notice after a rebase, with an Undo button. {name} brings the spaces it needs in Chinese.',
	),
	rebaseForward: message(
		'gitGraphOperations.rebase.forward',
		'What a rebase does when the branch has nothing the other lacks.',
	),
	rebaseMerges: message(
		'gitGraphOperations.rebase.merges',
		'Warning before a rebase that flattens merges.',
	),
	rebaseSubmit: message('gitGraphOperations.rebase.submit', 'Button that rebases.'),
	rebaseSummary: message(
		'gitGraphOperations.rebase.summary',
		'What a rebase does, in one sentence.',
	),
	rebaseTitle: message(
		'gitGraphOperations.rebase.title',
		'Title of the dialog of a rebase. {name} brings the spaces it needs in Chinese.',
	),
	referenceName: message(
		'gitGraphOperations.reference.name',
		'A branch or tag in the middle of a sentence, with the spaces that set it off where the language has none between its words.',
	),
	refusedApart: message(
		'gitGraphOperations.refused.apart',
		'At the end of a dimmed menu item: commits can only be combined when they follow one another.',
	),
	refusedAway: message(
		'gitGraphOperations.refused.away',
		'At the end of a dimmed menu item: the window has no connection to the machine that has the repository.',
	),
	refusedBusy: message('gitGraphOperations.refused.busy', 'At the end of a dimmed menu item.'),
	refusedChanges: message(
		'gitGraphOperations.refused.changes',
		'At the end of a dimmed menu item.',
	),
	refusedClosed: message(
		'gitGraphOperations.refused.closed',
		'At the end of a dimmed menu item: no terminal or window has the repository open now, so Git can do nothing there.',
	),
	refusedCurrent: message(
		'gitGraphOperations.refused.current',
		'At the end of the dimmed Delete of the current branch.',
	),
	refusedDetached: message(
		'gitGraphOperations.refused.detached',
		'At the end of a dimmed menu item that needs a current branch.',
	),
	refusedElsewhere: message(
		'gitGraphOperations.refused.elsewhere',
		'At the end of a dimmed menu item: the commits are in another branch than the current one.',
	),
	refusedFirst: message(
		'gitGraphOperations.refused.first',
		'At the end of a dimmed menu item: there is no commit before it.',
	),
	refusedHas: message(
		'gitGraphOperations.refused.has',
		'At the end of the dimmed Merge of a branch.',
	),
	refusedLong: message('gitGraphOperations.refused.long', 'At the end of a dimmed menu item.'),
	refusedMain: message(
		'gitGraphOperations.refused.main',
		'At the end of the dimmed Delete of the remote’s main branch.',
	),
	refusedMerge: message(
		'gitGraphOperations.refused.merge',
		'At the end of a dimmed menu item: commits below a merge cannot be edited.',
	),
	refusedMergeItself: message(
		'gitGraphOperations.refused.mergeItself',
		'At the end of a dimmed menu item.',
	),
	refusedNoBranch: message(
		'gitGraphOperations.refused.noBranch',
		'At the end of the dimmed “Move Another Branch Here”.',
	),
	refusedNoRemote: message(
		'gitGraphOperations.refused.noRemote',
		'At the end of a dimmed menu item.',
	),
	refusedNothing: message(
		'gitGraphOperations.refused.nothing',
		'At the end of the dimmed “Clean Up Branches”.',
	),
	refusedOperation: message(
		'gitGraphOperations.refused.operation',
		'At the end of a dimmed menu item while an operation is in progress.',
	),
	refusedOwn: message(
		'gitGraphOperations.refused.own',
		'At the end of the dimmed Update of a branch that cannot just move forward.',
	),
	refusedPullFirst: message(
		'gitGraphOperations.refused.pullFirst',
		'At the end of the dimmed Push of a branch that only lacks the remote’s commits.',
	),
	refusedSentence: message(
		'gitGraphOperations.refused.sentence',
		'Makes a sentence of one of the reasons above, for the notice of a toolbar button that cannot do its work now.',
	),
	refusedSwitchFirst: message(
		'gitGraphOperations.refused.switchFirst',
		'Why a row of a menu cannot run yet: it changes a branch that is not checked out.',
	),
	refusedUnpushed: message(
		'gitGraphOperations.refused.unpushed',
		'At the end of the dimmed “Open on GitHub” of a commit no remote has.',
	),
	refusedUnread: message(
		'gitGraphOperations.refused.unread',
		'At the end of a dimmed menu item: the graph has not read the history far enough back.',
	),
	refusedUpToDate: message(
		'gitGraphOperations.refused.upToDate',
		'At the end of the dimmed Push of a branch with nothing to push.',
	),
	refusedWorktree: message(
		'gitGraphOperations.refused.worktree',
		'At the end of a dimmed menu item of a branch another worktree has checked out; {place} is a Workspace or folder.',
	),
	removeDone: message(
		'gitGraphOperations.remove.done',
		'Notice after commits were removed, with an Undo button.',
	),
	removeSubmit: message(
		'gitGraphOperations.remove.submit',
		'Button that removes commits from the current branch.',
	),
	removeSummary: message('gitGraphOperations.remove.summary', 'What removing commits does.'),
	removeTitle: message(
		'gitGraphOperations.remove.title',
		'Title of the dialog. {name} is the commit’s message in quotation marks.',
	),
	renameKeeps: message(
		'gitGraphOperations.rename.keeps',
		'Said before renaming a branch that follows a remote one.',
	),
	renameSubmit: message('gitGraphOperations.rename.submit', 'Button that renames a branch.'),
	renameTitle: message('gitGraphOperations.rename.title', 'Title of the dialog.'),
	resetBack: message(
		'gitGraphOperations.reset.back',
		'Title of the dialog that moves a branch that is not checked out to an earlier commit of its own. {name} brings the spaces it needs in Chinese.',
	),
	resetComes: message(
		'gitGraphOperations.reset.comes',
		'What moving the current branch to a commit of another one brings.',
	),
	resetDone: message(
		'gitGraphOperations.reset.done',
		'Notice after a reset of the current branch, with an Undo button. {name} brings the spaces it needs in Chinese.',
	),
	resetFiles: message(
		'gitGraphOperations.reset.files',
		'Accessible name of the choice between keeping and discarding changes.',
	),
	resetHard: message('gitGraphOperations.reset.hard', 'Way to reset; Git’s --hard.'),
	resetHardDetail: message('gitGraphOperations.reset.hardDetail', 'What a hard reset does.'),
	resetHardLoses: message(
		'gitGraphOperations.reset.hardLoses',
		'Above the files whose uncommitted changes a hard reset throws away.',
	),
	resetKeep: message('gitGraphOperations.reset.keep', 'Way to reset; Git’s --keep.'),
	resetKeepDetail: message(
		'gitGraphOperations.reset.keepDetail',
		'What a reset with --keep does when nothing is uncommitted.',
	),
	resetKeepDetailStays: message(
		'gitGraphOperations.reset.keepDetailStays',
		'What a reset with --keep does.',
	),
	resetLeaves: message(
		'gitGraphOperations.reset.leaves',
		'Above the commits a branch no longer has once it is moved.',
	),
	resetMixed: message('gitGraphOperations.reset.mixed', 'Way to reset; Git’s --mixed.'),
	resetMixedDetail: message('gitGraphOperations.reset.mixedDetail', 'What a mixed reset does.'),
	resetSoft: message('gitGraphOperations.reset.soft', 'Way to reset; Git’s --soft.'),
	resetSoftDetail: message(
		'gitGraphOperations.reset.softDetail',
		'What a soft reset does, below the mixed one.',
	),
	resetSubmit: message(
		'gitGraphOperations.reset.submit',
		'Button that resets the current branch to a commit.',
	),
	resetSubmitHard: message(
		'gitGraphOperations.reset.submitHard',
		'The same button while all changes are discarded.',
	),
	resetTakeBack: message(
		'gitGraphOperations.reset.takeBack',
		'Title of the dialog that undoes the latest commit, whose changes stay in the files. {name} is its message in quotation marks.',
	),
	resetTakeBackDone: message(
		'gitGraphOperations.reset.takeBackDone',
		'Notice after the latest commit was undone, with an Undo button. {name} is its message in quotation marks.',
	),
	resetTakeBackSubmit: message(
		'gitGraphOperations.reset.takeBackSubmit',
		'Button that undoes the latest commit; the name Source Control has for it.',
	),
	resetTakeBackSubmitHard: message(
		'gitGraphOperations.reset.takeBackSubmitHard',
		'The same button while all changes are discarded.',
	),
	resetTitle: message(
		'gitGraphOperations.reset.title',
		'Title of the dialog that resets the current branch to a commit. {name} brings the spaces it needs in Chinese.',
	),
	resetTo: message(
		'gitGraphOperations.reset.to',
		'Title of the dialog that moves a branch that is not checked out to a commit it was not made on.',
	),
	revertDone: message(
		'gitGraphOperations.revert.done',
		'Notice after a revert, with an Undo button.',
	),
	revertPause: message(
		'gitGraphOperations.revert.pause',
		'Below the commits whose changes are undone.',
	),
	revertSide: message(
		'gitGraphOperations.revert.side',
		'Question above the two sides of a merge commit.',
	),
	revertSubmit: message(
		'gitGraphOperations.revert.submit',
		'Button that adds commits taking back what others changed; Git’s revert.',
	),
	revertSummary: message(
		'gitGraphOperations.revert.summary',
		'What a revert does, below a title that names the changes.',
	),
	revertTitle: message(
		'gitGraphOperations.revert.title',
		'Title of the dialog. {name} is the commit’s message in quotation marks.',
	),
	rewordDone: message(
		'gitGraphOperations.reword.done',
		'Notice after a commit’s message was changed, with an Undo button.',
	),
	rewordSubmit: message(
		'gitGraphOperations.reword.submit',
		'Button that changes a commit’s message.',
	),
	rewordTitle: message(
		'gitGraphOperations.reword.title',
		'Title of the dialog. {name} is the message as it is, in quotation marks.',
	),
	saveHint: message(
		'gitGraphOperations.save.hint',
		'Below the checkbox that saves open files, while it is off.',
	),
	saveLabel: message(
		'gitGraphOperations.save.label',
		'Checkbox when stashing while open files have unsaved text. {name} is a file; it brings the spaces it needs in Chinese.',
	),
	sharedCopies: message(
		'gitGraphOperations.shared.copies',
		'Warning before commits that a remote has are changed, for a branch that is not on a remote itself.',
	),
	sharedLocal: message(
		'gitGraphOperations.shared.local',
		'Warning before commits that other branches here have too are changed. {names} is one branch, two, or one and how many others.',
	),
	sharedOthers: message(
		'gitGraphOperations.shared.others',
		'Joined to the name of a branch by “and”, where more than one other is meant.',
	),
	sharedRewrite: message(
		'gitGraphOperations.shared.rewrite',
		'Warning before commits that the branch’s remote has are changed.',
	),
	sideDetail: message(
		'gitGraphOperations.side.detail',
		'Below one side of a merge commit: the commit its changes are measured from.',
	),
	sideLabel: message(
		'gitGraphOperations.side.label',
		'One side of a merge commit. Both are a branch or a commit’s message in quotation marks; they bring the spaces they need in Chinese.',
	),
	stashBranchSummary: message(
		'gitGraphOperations.stashBranch.summary',
		'What creating a branch from a stash does.',
	),
	stashDone: message(
		'gitGraphOperations.stash.done',
		'Notice after a stash was deleted, with an Undo button. {name} is its message in quotation marks.',
	),
	stashSubmit: message(
		'gitGraphOperations.stash.submit',
		'Button that stashes the uncommitted changes.',
	),
	stashSummary: message('gitGraphOperations.stash.summary', 'What stashing does.'),
	stashTitle: message('gitGraphOperations.stash.title', 'Title of the dialog.'),
	stashUntracked: message(
		'gitGraphOperations.stash.untracked',
		'Checkbox: whether files Git does not follow yet are stashed too.',
	),
	switchBehind: message(
		'gitGraphOperations.switch.behind',
		'Notice after switching to the local branch of a remote one, with an Update button.',
	),
	switchOther: message(
		'gitGraphOperations.switch.other',
		'In the dialog for a remote branch whose name another local branch has.',
	),
	switchUpdate: message(
		'gitGraphOperations.switch.update',
		'Button that moves a branch forward to its remote one.',
	),
	tagDeleteDone: message(
		'gitGraphOperations.tagDelete.done',
		'Notice after a tag was deleted, with an Undo button.',
	),
	tagDeleteRemote: message('gitGraphOperations.tagDelete.remote', 'Checkbox when deleting a tag.'),
	tagDeleteSubmit: message('gitGraphOperations.tagDelete.submit', 'Button that deletes a tag.'),
	tagDeleteTitle: message('gitGraphOperations.tagDelete.title', 'Title of the dialog.'),
	tagMessageHint: message(
		'gitGraphOperations.tag.messageHint',
		'Below the optional message of a new tag.',
	),
	tagPush: message('gitGraphOperations.tag.push', 'Checkbox when creating a tag.'),
	tagPushed: message('gitGraphOperations.tag.pushed', 'Notice after a tag was pushed.'),
	tagSubmit: message('gitGraphOperations.tag.submit', 'Button that creates a tag.'),
	tagTaken: message('gitGraphOperations.tag.taken', 'Why a tag could not be pushed.'),
	tagTitle: message(
		'gitGraphOperations.tag.title',
		'Title of the dialog. {name} brings the spaces it needs in Chinese.',
	),
	undoAsideSummary: message(
		'gitGraphOperations.undo.asideSummary',
		'What undoing a change does whose result the uncommitted changes conflict with.',
	),
	undoAsideTitle: message(
		'gitGraphOperations.undo.asideTitle',
		'Title of the dialog that asks before a change is undone whose result the uncommitted changes conflict with.',
	),
	undoMoved: message(
		'gitGraphOperations.undo.moved',
		'Why Undo no longer runs; a button opens the list of the branch’s earlier positions.',
	),
	undoMovedDetached: message(
		'gitGraphOperations.undo.movedDetached',
		'Why Undo no longer runs after another branch or commit was checked out.',
	),
	undoPositions: message(
		'gitGraphOperations.undo.positions',
		'Button that opens the list of a branch’s earlier positions.',
	),
	undoSubmit: message(
		'gitGraphOperations.undo.submit',
		'Button on a notice that takes back what was just done.',
	),
	upstreamField: message(
		'gitGraphOperations.upstream.field',
		'Label of the choice which remote branch a branch follows.',
	),
	upstreamNone: message(
		'gitGraphOperations.upstream.none',
		'Choice: the branch follows no remote branch.',
	),
	upstreamSubmit: message(
		'gitGraphOperations.upstream.submit',
		'Button that sets which remote branch a branch follows.',
	),
	upstreamSummary: message(
		'gitGraphOperations.upstream.summary',
		'What following a remote branch means.',
	),
	upstreamTitle: message('gitGraphOperations.upstream.title', 'Title of the dialog.'),
	webTitle: message(
		'gitGraphOperations.web.title',
		'Name of the action that opens the page of a commit, branch or tag on GitHub, GitLab or a similar site.',
	),
	wordCheckout: message(
		'gitGraphOperations.word.checkout',
		'Git’s own word, shown muted at the end of a menu item for people who meet it elsewhere; in other languages the usual translation stands before it.',
	),
	wordDetached: message(
		'gitGraphOperations.word.detached',
		'Git’s own word beside “Just look around”.',
	),
	wordDrop: message('gitGraphOperations.word.drop', 'Git’s own word for removing a commit.'),
	wordForward: message(
		'gitGraphOperations.word.forward',
		'Git’s own word for moving a branch to a commit that has all of its own already; in other languages the usual translation stands before it.',
	),
	wordInteractive: message(
		'gitGraphOperations.word.interactive',
		'Git’s own word for editing several commits.',
	),
	wordMerge: message('gitGraphOperations.word.merge', 'Git’s own word for merging.'),
	wordPick: message(
		'gitGraphOperations.word.pick',
		'Git’s own word for copying a commit; in other languages the usual translation stands before it.',
	),
	wordPop: message(
		'gitGraphOperations.word.pop',
		'Git’s own word for applying and deleting a stash.',
	),
	wordPrune: message(
		'gitGraphOperations.word.prune',
		'Git’s own word for forgetting the branches a remote no longer has.',
	),
	wordRebase: message(
		'gitGraphOperations.word.rebase',
		'Git’s own word for putting a branch on top of another; in other languages the usual translation stands before it.',
	),
	wordReflog: message(
		'gitGraphOperations.word.reflog',
		'Git’s own word for the record of a branch’s earlier positions.',
	),
	wordReset: message(
		'gitGraphOperations.word.reset',
		'Git’s own word for moving a branch; in other languages the usual translation stands before it.',
	),
	wordRevert: message(
		'gitGraphOperations.word.revert',
		'Git’s own word for undoing a commit’s changes with a new one; in other languages the usual translation stands before it.',
	),
	wordSquash: message(
		'gitGraphOperations.word.squash',
		'Git’s own word for making one commit of several; in other languages the usual translation stands before it.',
	),
	wordStash: message('gitGraphOperations.word.stash', 'Git’s own word for putting changes aside.'),
	wordUpstream: message(
		'gitGraphOperations.word.upstream',
		'Git’s own word for the remote branch a branch follows; in other languages the usual translation stands before it.',
	),
});
