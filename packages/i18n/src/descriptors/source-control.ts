import { defineMessages } from 'react-intl';

import { enUSSourceControlMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSSourceControlMessages);

/** The File Bar's Source Control view: VS Code's Git experience over the Workspace's repositories. */
export const sourceControlMessages = defineMessages({
	actionCategory: message(
		'sourceControl.actions.category',
		'Category of Source Control’s Git Actions in Action search, as VS Code’s Git commands are grouped.',
	),
	addRemote: message('sourceControl.actions.addRemote', 'Title of the Add Remote Action.'),
	blameNotCommitted: message(
		'sourceControl.blame.notCommitted',
		'Blame of a line whose change is in no commit yet.',
	),
	blameNotCommittedStaged: message(
		'sourceControl.blame.notCommittedStaged',
		'Blame of a line whose change is staged and in no commit yet.',
	),
	blameStatus: message(
		'sourceControl.blame.status',
		'Blame of a line: who last changed it, and how long ago.',
	),
	blameTitle: message(
		'sourceControl.blame.title',
		'Tooltip of the blame of a line in no commit yet.',
	),
	branch: message('sourceControl.actions.branch', 'Title of the Create Branch Action.'),
	branchDeleteActive: message(
		'sourceControl.branch.deleteActive',
		'Told when the branch to delete is the one checked out.',
	),
	branchDeleteActiveRemote: message(
		'sourceControl.branch.deleteActiveRemote',
		'Told when the remote branch to delete is the one the branch checked out follows.',
	),
	branchDeleteAnyway: message(
		'sourceControl.branch.deleteAnyway',
		'Answer that deletes a branch that is not fully merged.',
	),
	branchDeletePick: message(
		'sourceControl.branch.deletePick',
		'Placeholder of the Delete Branch picker.',
	),
	branchDeleteRemotePick: message(
		'sourceControl.branch.deleteRemotePick',
		'Placeholder of the Delete Remote Branch picker.',
	),
	branchExists: message(
		'sourceControl.branch.exists',
		'Why the name typed for a branch cannot be used.',
	),
	branchFrom: message(
		'sourceControl.actions.branchFrom',
		'Title of the Create Branch From Action.',
	),
	branchFromPick: message(
		'sourceControl.branch.fromPick',
		'Placeholder of the picker of what a new branch starts at.',
	),
	branchInvalid: message(
		'sourceControl.branch.invalid',
		'Error when Git refuses a branch’s new name.',
	),
	branchMenu: message(
		'sourceControl.menu.branch',
		'Submenu of More Actions with the commands of branches.',
	),
	branchName: message(
		'sourceControl.branch.name',
		'Placeholder of the field that asks for a branch’s name.',
	),
	branchNamedExists: message(
		'sourceControl.branch.namedExists',
		'Error when a branch already has the new name.',
	),
	branchNamePrompt: message(
		'sourceControl.branch.namePrompt',
		'Prompt of the field that asks for a branch’s name.',
	),
	branchNew: message(
		'sourceControl.branch.new',
		'The name a branch takes when what was typed cannot be one.',
	),
	branchNotMerged: message(
		'sourceControl.branch.notMerged',
		'Question before deleting a branch whose commits are on no other branch.',
	),
	buttonCommit: message(
		'sourceControl.button.commit',
		'Title of the action button that commits, and of the Commit Action.',
	),
	buttonCommitAmend: message(
		'sourceControl.button.commitAmend',
		"Title of the action button's command that amends the last commit.",
	),
	buttonCommitAndPush: message(
		'sourceControl.button.commitAndPush',
		"Title of the action button's command that commits, then pushes.",
	),
	buttonCommitAndSync: message(
		'sourceControl.button.commitAndSync',
		"Title of the action button's command that commits, then syncs.",
	),
	buttonContinue: message(
		'sourceControl.button.continue',
		'Title of the action button that continues a rebase or merge.',
	),
	buttonPublish: message(
		'sourceControl.button.publish',
		'Title of the action button that publishes the current branch.',
	),
	buttonSync: message(
		'sourceControl.button.sync',
		'Title of the action button that pulls and pushes; the commit counts follow it.',
	),
	buttonTooltipCommit: message(
		'sourceControl.button.tooltip.commit',
		'Tooltip of the Commit button without a branch.',
	),
	buttonTooltipCommitAndPush: message(
		'sourceControl.button.tooltip.commitAndPush',
		'Tooltip of the Commit & Push button.',
	),
	buttonTooltipCommitAndSync: message(
		'sourceControl.button.tooltip.commitAndSync',
		'Tooltip of the Commit & Sync button.',
	),
	buttonTooltipCommitOnBranch: message(
		'sourceControl.button.tooltip.commitOnBranch',
		'Tooltip of the Commit button; branch is the current branch.',
	),
	buttonTooltipCommittingAndPushing: message(
		'sourceControl.button.tooltip.committingAndPushing',
		'Tooltip of the Commit & Push button while it runs.',
	),
	buttonTooltipCommittingAndSyncing: message(
		'sourceControl.button.tooltip.committingAndSyncing',
		'Tooltip of the Commit & Sync button while it runs.',
	),
	buttonTooltipContinueMerge: message(
		'sourceControl.button.tooltip.continueMerge',
		'Tooltip of the Continue button during a merge.',
	),
	buttonTooltipContinueRebase: message(
		'sourceControl.button.tooltip.continueRebase',
		'Tooltip of the Continue button during a rebase.',
	),
	buttonTooltipContinuingMerge: message(
		'sourceControl.button.tooltip.continuingMerge',
		'Tooltip of the Continue button while a merge continues.',
	),
	buttonTooltipContinuingRebase: message(
		'sourceControl.button.tooltip.continuingRebase',
		'Tooltip of the Continue button while a rebase continues.',
	),
	buttonTooltipPublish: message(
		'sourceControl.button.tooltip.publish',
		'Tooltip of the Publish Branch button; branch is the current branch.',
	),
	buttonTooltipPublishing: message(
		'sourceControl.button.tooltip.publishing',
		'Tooltip of the Publish Branch button while it runs.',
	),
	changesMenu: message(
		'sourceControl.menu.changes',
		'Submenu of More Actions that stages, unstages and discards every change.',
	),
	changeTitle: message(
		'sourceControl.changeTitle',
		'Title of a change’s tab: the file’s name, then the version or state it shows.',
	),
	changes: message(
		'sourceControl.changes.label',
		'Title of the section that lists the repositories’ changes, as VS Code’s Changes view.',
	),
	checkout: message('sourceControl.actions.checkout', 'Title of the Checkout to Action.'),
	checkoutCommitting: message(
		'sourceControl.checkout.committing',
		'Hover text of a repository’s branch while a commit runs. {head} is the branch with its marks.',
	),
	checkoutCreateBranch: message(
		'sourceControl.branch.checkoutCreateBranch',
		'Item of the Checkout to picker that creates a branch.',
	),
	checkoutCreateBranchFrom: message(
		'sourceControl.branch.checkoutCreateBranchFrom',
		'Item of the Checkout to picker that creates a branch from another reference.',
	),
	checkoutDetached: message(
		'sourceControl.branch.checkoutDetached',
		'Item of the Checkout to picker that picks a commit to check out detached.',
	),
	checkoutDetachedPick: message(
		'sourceControl.branch.checkoutDetachedPick',
		'Placeholder of the picker of Checkout detached.',
	),
	checkoutForce: message(
		'sourceControl.branch.checkoutForce',
		'Answer that discards the local changes and checks out.',
	),
	checkoutMigrate: message(
		'sourceControl.branch.checkoutMigrate',
		'Answer that takes the local changes along to what is checked out.',
	),
	checkoutOverwritten: message(
		'sourceControl.branch.checkoutOverwritten',
		'Question when a checkout would overwrite local changes.',
	),
	checkoutPick: message(
		'sourceControl.branch.checkoutPick',
		'Placeholder of the Checkout to picker.',
	),
	checkoutRebasing: message(
		'sourceControl.checkout.rebasing',
		'A repository’s branch while a rebase stops in it. {head} is the branch with its marks.',
	),
	checkoutRunning: message(
		'sourceControl.checkout.running',
		'Tooltip of a repository’s branch while one is checked out; the label names it.',
	),
	checkoutStash: message(
		'sourceControl.branch.checkoutStash',
		'Answer that stashes the local changes and checks out.',
	),
	checkoutSyncing: message(
		'sourceControl.checkout.syncing',
		'Hover text of a repository’s branch while a sync runs. {head} is the branch with its marks.',
	),
	checkoutTooltip: message(
		'sourceControl.checkout.tooltip',
		'Tooltip of a repository’s branch, which opens the Checkout to picker.',
	),
	closeOtherRepositories: message(
		'sourceControl.actions.closeOtherRepositories',
		'Action in a repository’s context menu that closes every other shown repository, as VS Code’s Close Other Repositories.',
	),
	closeQuickDiff: message(
		'sourceControl.actions.closeQuickDiff',
		'Action that closes the peek at a change in a file’s editor.',
	),
	closeRepository: message(
		'sourceControl.actions.closeRepository',
		'Action in a repository’s context menu that stops showing it until it is reopened, as VS Code’s Close Repository.',
	),
	closedRepositoriesPlaceholder: message(
		'sourceControl.closedRepositories.placeholder',
		'Placeholder of the quick pick that lists the repositories the person closed.',
	),
	closedRepositoriesTitle: message(
		'sourceControl.closedRepositories.title',
		'Title of the quick pick that reopens repositories the person closed.',
	),
	collapseAll: message(
		'sourceControl.actions.collapseAll',
		'Group menu Action that collapses every folder of the group in tree view.',
	),
	collapseAllRepositories: message(
		'sourceControl.actions.collapseAllRepositories',
		'Changes title button that collapses the row of every repository it shows, as VS Code’s Collapse All Repositories.',
	),
	commitAll: message(
		'sourceControl.actions.commitAll',
		'Action that stages every change and commits, as VS Code’s Commit All.',
	),
	commitAllAmend: message(
		'sourceControl.actions.commitAllAmend',
		'Action that stages every change and amends the last commit.',
	),
	commitAllSigned: message(
		'sourceControl.actions.commitAllSigned',
		'Action that stages every change and commits with a Signed-off-by line.',
	),
	commitEmpty: message(
		'sourceControl.commit.empty',
		'Button of the notice that nothing changed, and its Action, that commits anyway.',
	),
	commitMenu: message(
		'sourceControl.menu.commit',
		'Submenu of More Actions with the commands that commit.',
	),
	commitMessageAccept: message(
		'sourceControl.commit.messageAccept',
		'Button over a commit message’s editor, and its Action, that commits with the message, as VS Code’s Commit.',
	),
	commitMessageDiscard: message(
		'sourceControl.commit.messageDiscard',
		'Button over a commit message’s editor, and its Action, that empties the message so that nothing is committed, as VS Code’s Cancel.',
	),
	commitNoChanges: message(
		'sourceControl.commit.noChanges',
		'Notice when a commit finds nothing to commit.',
	),
	commitSaveAll: message(
		'sourceControl.commit.saveAll',
		'Answer that saves the unsaved files and commits.',
	),
	commitSigned: message(
		'sourceControl.actions.commitSigned',
		'Action that commits with a Signed-off-by line.',
	),
	commitStaged: message(
		'sourceControl.actions.commitStaged',
		'Action that commits the staged changes.',
	),
	commitStagedAmend: message(
		'sourceControl.actions.commitStagedAmend',
		'Action that amends the last commit with the staged changes.',
	),
	commitStagedSigned: message(
		'sourceControl.actions.commitStagedSigned',
		'Action that commits the staged changes with a Signed-off-by line.',
	),
	commitUnsaved: message(
		'sourceControl.commit.unsaved',
		'Question before committing while files have unsaved changes.',
	),
	commitUnsavedAnyway: message(
		'sourceControl.commit.unsavedAnyway',
		'Answer that commits without the unsaved changes.',
	),
	commitUnsavedDetail: message(
		'sourceControl.commit.unsavedDetail',
		'What the question before committing with unsaved files asks.',
	),
	compareWithWorkspace: message(
		'sourceControl.actions.compareWithWorkspace',
		'Title of the command that compares a changed file of a worktree with the main checkout’s file.',
	),
	conflictCancel: message(
		'sourceControl.conflicts.cancel',
		'Button that cancels the questions asked before files with merge conflicts are staged.',
	),
	conflictDeletedByThem: message(
		'sourceControl.conflicts.deletedByThem',
		'Question before staging a file that the merged branch deleted; name is the file’s name.',
	),
	conflictDeletedByUs: message(
		'sourceControl.conflicts.deletedByUs',
		'Question before staging a file that the current branch deleted; name is the file’s name.',
	),
	conflictDeleteFile: message(
		'sourceControl.conflicts.deleteFile',
		'Answer that deletes a file one branch deleted and the other changed.',
	),
	conflictKeepOurs: message(
		'sourceControl.conflicts.keepOurs',
		'Answer that keeps the current branch’s version of a file the merged branch deleted.',
	),
	conflictKeepTheirs: message(
		'sourceControl.conflicts.keepTheirs',
		'Answer that keeps the merged branch’s version of a file the current branch deleted.',
	),
	conflictStage: message(
		'sourceControl.conflicts.stage',
		'Question before staging files that still hold merge conflict markers; name is the only file’s name.',
	),
	conflictWhat: message(
		'sourceControl.conflicts.what',
		'Asks, below that one branch deleted a file and the other changed it, which to keep.',
	),
	conflictYes: message(
		'sourceControl.conflicts.yes',
		'Answer that stages files that still hold merge conflict markers.',
	),
	createTag: message('sourceControl.actions.createTag', 'Title of the Create Tag Action.'),
	createWorktree: message(
		'sourceControl.actions.createWorktree',
		'Title of the command that creates a worktree of a repository and opens it in a Workspace.',
	),
	deleteBranch: message('sourceControl.actions.deleteBranch', 'Title of the Delete Branch Action.'),
	deletePermanently: message(
		'sourceControl.actions.deletePermanently',
		'Action and confirmation button that delete untracked files the trash could not take, as VS Code’s Delete Permanently.',
	),
	deleteRemoteBranch: message(
		'sourceControl.actions.deleteRemoteBranch',
		'Title of the Delete Remote Branch Action.',
	),
	deleteRemoteTag: message(
		'sourceControl.actions.deleteRemoteTag',
		'Title of the Delete Remote Tag Action.',
	),
	deleteTag: message('sourceControl.actions.deleteTag', 'Title of the Delete Tag Action.'),
	deleteUntrackedConfirm: message(
		'sourceControl.discard.untracked.confirm',
		'Button that moves the untracked files the question names to the trash. {os} is the operating system of the machine holding them.',
	),
	deleteUntrackedDescription: message(
		'sourceControl.discard.untracked.description',
		'Explanation under the question before moving untracked files to the trash. {os} is the operating system of the machine holding them; {count} is how many files.',
	),
	deleteUntrackedTitle: message(
		'sourceControl.discard.untracked.title',
		'Question before moving untracked files to the trash. {count} is how many files; {name} is the file’s name when there is one.',
	),
	deleteWorktree: message(
		'sourceControl.actions.deleteWorktree',
		'Title of the command that closes a worktree’s Workspace and deletes the worktree.',
	),
	discard: message(
		'sourceControl.actions.discard',
		'Action and row button that discard the chosen files’ changes, as VS Code’s Discard Changes.',
	),
	discardAll: message(
		'sourceControl.actions.discardAll',
		'Action and button on the Changes group that discard every change in it, as VS Code’s Discard All Changes.',
	),
	discardMixedDescription: message(
		'sourceControl.discard.mixed.description',
		'Explanation under the question before discarding untracked and tracked files together. {os} is the machine’s operating system; {untracked} and {tracked} count each kind; {name} is the tracked file’s name when there is one.',
	),
	discardTrackedConfirm: message(
		'sourceControl.discard.tracked.confirm',
		'Button that discards the changes the question names. {count} is how many files.',
	),
	discardTrackedDescription: message(
		'sourceControl.discard.tracked.description',
		'Explanation under the question before discarding tracked files’ changes. {count} is how many files.',
	),
	discardTrackedTitle: message(
		'sourceControl.discard.tracked.title',
		'Question before discarding tracked files’ changes. {count} is how many files; {name} is the file’s name when there is one.',
	),
	errorAuthenticationFailed: message(
		'sourceControl.error.authenticationFailed',
		'Error when the remote refuses the credentials; remote is the address Git names.',
	),
	errorAuthenticationFailedPlain: message(
		'sourceControl.error.authenticationFailedPlain',
		'Error when the remote refuses the credentials and Git names no address.',
	),
	errorCherryPickConflict: message(
		'sourceControl.error.cherryPickConflict',
		'Warning when a cherry pick left conflicts.',
	),
	errorCherryPickEmpty: message(
		'sourceControl.error.cherryPickEmpty',
		'Told when a cherry pick changes nothing.',
	),
	errorConflict: message(
		'sourceControl.error.conflict',
		'Warning when a pull or sync leaves merge conflicts.',
	),
	errorDirtyWorkTree: message(
		'sourceControl.error.dirtyWorkTree',
		'Error when local changes keep Git from updating the working tree.',
	),
	errorDisconnected: message(
		'sourceControl.error.disconnected',
		'Git failed because the link to the machine that holds the repository dropped.',
	),
	errorEmptyCommitMessage: message(
		'sourceControl.error.emptyCommitMessage',
		'Notice when Git cancels a commit for its empty message.',
	),
	errorGeneric: message('sourceControl.error.generic', 'Git failed without saying why.'),
	errorGit: message(
		'sourceControl.error.git',
		'Git failed. {hint} is the first line of Git’s own error output, shown as Git wrote it.',
	),
	errorNoUserConfigured: message(
		'sourceControl.error.noUserConfigured',
		'Error when a commit finds no Git identity.',
	),
	errorOpenGitLog: message(
		'sourceControl.error.openGitLog',
		'Button of a card that tells of a Git failure, which opens the Git Output tab, as VS Code’s Open Git Log shows Git’s output.',
	),
	errorPermissionDenied: message(
		'sourceControl.error.permissionDenied',
		'Git failed because the person may not change these files.',
	),
	errorPushRejected: message(
		'sourceControl.error.pushRejected',
		'Error when the remote rejects a push.',
	),
	errorShowChanges: message(
		'sourceControl.error.showChanges',
		'Button of a card that tells of conflicts a Git command left, which shows the Source Control view.',
	),
	errorStashConflict: message(
		'sourceControl.error.stashConflict',
		'Warning when applying a stash left conflicts.',
	),
	errorTimeout: message(
		'sourceControl.error.timeout',
		'Git failed because the machine took too long to answer.',
	),
	errorUnavailable: message(
		'sourceControl.error.unavailable',
		'Git failed because the machine’s file service is not running.',
	),
	expandAllRepositories: message(
		'sourceControl.actions.expandAllRepositories',
		'Changes title button that expands the row of every repository it shows, as VS Code’s Expand All Repositories.',
	),
	fetch: message('sourceControl.actions.fetch', 'Title of the Fetch Action.'),
	fetchAll: message(
		'sourceControl.actions.fetchAll',
		'Title of the Fetch From All Remotes Action.',
	),
	fetchPrune: message('sourceControl.actions.fetchPrune', 'Title of the Fetch (Prune) Action.'),
	goToNextChange: message(
		'sourceControl.actions.goToNextChange',
		'Action that moves the editor’s cursor to the next change of its file, as VS Code’s Go to Next Change.',
	),
	goToPreviousChange: message(
		'sourceControl.actions.goToPreviousChange',
		'Action that moves the editor’s cursor to the previous change of its file, as VS Code’s Go to Previous Change.',
	),
	graph: message(
		'sourceControl.graph.title',
		'Title of the section that draws a repository’s history as a graph.',
	),
	graphActiveRepository: message(
		'sourceControl.graph.activeRepository',
		'Describes the choice that shows the graph of the repository used last.',
	),
	graphAll: message(
		'sourceControl.graph.all',
		'The choice of every reference for the graph to show.',
	),
	graphAllReferences: message(
		'sourceControl.graph.allReferences',
		'Describes the choice of every reference for the graph to show.',
	),
	graphAuto: message(
		'sourceControl.graph.auto',
		'The choice that lets the graph follow the active repository, or the branch checked out.',
	),
	graphCheckout: message(
		'sourceControl.actions.graphCheckout',
		'Title of the graph command that checks out a branch or tag on a commit.',
	),
	graphCheckoutDetached: message(
		'sourceControl.actions.graphCheckoutDetached',
		'Title of the graph command that checks out a commit without a branch.',
	),
	graphCherryPick: message(
		'sourceControl.actions.graphCherryPick',
		'Title of the graph command that applies a commit on the current branch.',
	),
	graphCompareFailed: message(
		'sourceControl.graph.compareFailed',
		'Told when the changes between two references cannot be read.',
	),
	graphCompareNone: message(
		'sourceControl.graph.compareNone',
		'Told when two references hold the same files.',
	),
	graphComparePick: message(
		'sourceControl.graph.comparePick',
		'Asks which reference to compare a commit of the graph with.',
	),
	graphCompareTitle: message(
		'sourceControl.graph.compareTitle',
		'Title of the tab that compares two references.',
	),
	graphCompareWith: message(
		'sourceControl.actions.graphCompareWith',
		'Title of the graph command that compares a commit with a picked reference.',
	),
	graphCompareWithMergeBase: message(
		'sourceControl.actions.graphCompareWithMergeBase',
		'Title of the graph command that compares a commit with the branch the current one is based on.',
	),
	graphCompareWithRemote: message(
		'sourceControl.actions.graphCompareWithRemote',
		'Title of the graph command that compares a commit with the current branch’s remote one.',
	),
	graphCurrentReferences: message(
		'sourceControl.graph.currentReferences',
		'Describes the choice of the current branch, its remote one and its base for the graph to show.',
	),
	graphDeleteBranch: message(
		'sourceControl.actions.graphDeleteBranch',
		'Title of the graph command that deletes a branch on a commit.',
	),
	graphDeleteTag: message(
		'sourceControl.actions.graphDeleteTag',
		'Title of the graph command that deletes a tag on a commit.',
	),
	graphEmpty: message(
		'sourceControl.graph.empty',
		'Shown in place of the graph of a repository without commits.',
	),
	graphIncoming: message(
		'sourceControl.graph.incoming',
		'The graph’s row of the commits only the remote branch has.',
	),
	graphIncomingTitle: message(
		'sourceControl.graph.incomingTitle',
		'Title of the tab that shows what the remote branch changed.',
	),
	graphItems: message('sourceControl.graph.items', 'How many references the graph shows.'),
	graphOutdated: message(
		'sourceControl.graph.outdated',
		'Badge of the graph while its rows do not follow what was fetched.',
	),
	graphOutdatedHint: message(
		'sourceControl.graph.outdatedHint',
		'Says how to bring an outdated graph up to date.',
	),
	graphOutgoing: message(
		'sourceControl.graph.outgoing',
		'The graph’s row of the commits only the current branch has.',
	),
	graphOutgoingTitle: message(
		'sourceControl.graph.outgoingTitle',
		'Title of the tab that shows what the current branch changed.',
	),
	graphReferencePicker: message(
		'sourceControl.actions.graphReferencePicker',
		'Title of the command that picks the references the graph shows.',
	),
	graphReferencePlaceholder: message(
		'sourceControl.graph.referencePlaceholder',
		'Asks which references the graph shows.',
	),
	graphRepositoryPicker: message(
		'sourceControl.actions.graphRepositoryPicker',
		'Title of the command that picks the repository the graph shows.',
	),
	graphRepositoryPlaceholder: message(
		'sourceControl.graph.repositoryPlaceholder',
		'Asks which repository the graph shows.',
	),
	graphRevealCurrent: message(
		'sourceControl.actions.graphRevealCurrent',
		'Title of the command that shows the commit checked out in the graph.',
	),
	graphTree: message('sourceControl.graph.tree', 'Accessible name of the graph’s list.'),
	graphVersionTitle: message(
		'sourceControl.graph.versionTitle',
		'Title of the tab that shows one version of a file.',
	),
	groupIndex: message('sourceControl.group.index', 'Group of changes added to the Git index.'),
	groupMerge: message('sourceControl.group.merge', 'Group of conflicted paths during a merge.'),
	groupWorkingTree: message(
		'sourceControl.group.workingTree',
		'Group of changes in the working tree, untracked files included.',
	),
	ignore: message(
		'sourceControl.actions.ignore',
		'Action that adds changed files to their repository’s .gitignore, as VS Code’s Add to .gitignore.',
	),
	incomingAdded: message(
		'sourceControl.incoming.added',
		'Hover text of the ↓A mark of a file its upstream added since the branch left it.',
	),
	incomingDeleted: message(
		'sourceControl.incoming.deleted',
		'Hover text of the ↓D mark of a file its upstream deleted since the branch left it.',
	),
	incomingModified: message(
		'sourceControl.incoming.modified',
		'Hover text of the ↓M mark of a file its upstream changed since the branch left it.',
	),
	incomingRenamed: message(
		'sourceControl.incoming.renamed',
		'Hover text of the ↓R mark of a file its upstream renamed since the branch left it.',
	),
	inputPlaceholder: message(
		'sourceControl.input.placeholder',
		"Placeholder of a repository's commit input, as VS Code words it; key is the Accept Input shortcut, branch the current branch or commit.",
	),
	inputPlaceholderNoBranch: message(
		'sourceControl.input.placeholderNoBranch',
		'Placeholder of a commit input in a repository without a HEAD; key is the Accept Input shortcut.',
	),
	inputRebaseMessage: message(
		'sourceControl.input.rebaseMessage',
		'Warning below a commit input whose message was changed while a rebase is under way.',
	),
	inputTooManyChanges: message(
		'sourceControl.input.tooManyChanges',
		"Warning below a commit input while the repository's status stopped at its bound.",
	),
	inputValidationClose: message(
		'sourceControl.input.validationClose',
		"Button that hides the commit input's warning.",
	),
	merge: message('sourceControl.actions.merge', 'Title of the Merge Action.'),
	mergePick: message('sourceControl.branch.mergePick', 'Placeholder of the Merge picker.'),
	moreActions: message(
		'sourceControl.actions.more',
		'Button on the Changes title that opens the menu of Source Control’s other Actions.',
	),
	multiDiffTitle: message(
		'sourceControl.multiDiffTitle',
		'Title of a group’s multi-diff tab: the provider, then the group.',
	),
	noticeAutofetch: message(
		'sourceControl.notice.autofetch',
		'Question after the first operation on a remote, whether to fetch from remotes periodically; “git fetch” is a command.',
	),
	noticeAutofetchLater: message(
		'sourceControl.notice.autofetchLater',
		'Answer to the autofetch question that leaves it for later.',
	),
	noticeAutofetchNo: message(
		'sourceControl.notice.autofetchNo',
		'Answer to the autofetch question that leaves it off and stops asking.',
	),
	noticeAutofetchYes: message(
		'sourceControl.notice.autofetchYes',
		'Answer to the autofetch question that turns it on.',
	),
	noticeDontShowAgain: message(
		'sourceControl.notice.dontShowAgain',
		'Button on a Source Control warning that turns that warning off for good.',
	),
	noticeDownloadGit: message(
		'sourceControl.notice.downloadGit',
		'Button on the missing-Git warning that opens Git’s download page in the browser.',
	),
	noticeHeadUnavailable: message(
		'sourceControl.notice.headUnavailable',
		'Warning when Open File (HEAD) finds no version to open; name is the file’s name.',
	),
	noticeIgnoreNo: message(
		'sourceControl.notice.ignoreNo',
		'Answer to the too-many-changes warning that leaves .gitignore as it is.',
	),
	noticeIgnoreYes: message(
		'sourceControl.notice.ignoreYes',
		'Answer to the too-many-changes warning that adds the folder it names to .gitignore.',
	),
	noticeLearnMore: message(
		'sourceControl.notice.learnMore',
		'Button on the unsafe repositories error that opens Git’s documentation about them in the browser.',
	),
	noticeLegacyGit: message(
		'sourceControl.notice.legacyGit',
		'Warning that the machine’s Git is older than Git 2; version is what Git reports.',
	),
	noticeMissingGit: message(
		'sourceControl.notice.missingGit',
		'Warning when the machine holding a Git repository the Workspace opened has no Git.',
	),
	noticeNoChanges: message(
		'sourceControl.notice.noChanges',
		'Information when Open Changes finds the Changes group empty.',
	),
	noticeOk: message(
		'sourceControl.notice.ok',
		'Button that closes the too-many-changes warning, which shows again in a later run.',
	),
	noticeParentAlways: message(
		'sourceControl.notice.parentAlways',
		'Answer to the parent repository question that opens these repositories and every later one without asking.',
	),
	noticeParentNever: message(
		'sourceControl.notice.parentNever',
		'Answer to the parent repository question that opens none and stops asking.',
	),
	noticeParentRepositories: message(
		'sourceControl.notice.parentRepositories',
		'Question when Git repositories above the open folder wait for the person’s consent; count is how many.',
	),
	noticeParentYes: message(
		'sourceControl.notice.parentYes',
		'Answer to the parent repository question that lists the repositories to pick which to open.',
	),
	noticeSubmodules: message(
		'sourceControl.notice.submodules',
		'Warning when a repository has more submodules than open with it; path is the repository’s folder, count how many it has and limit how many open.',
	),
	noticeTooManyChanges: message(
		'sourceControl.notice.tooManyChanges',
		'Warning when a repository’s status stopped at its limit; path is the repository’s folder.',
	),
	noticeTooManyChangesIgnore: message(
		'sourceControl.notice.tooManyChangesIgnore',
		'The same warning where the repository holds a large folder it does not ignore, with a question; folder is the folder’s name.',
	),
	noticeUnsafeRepositories: message(
		'sourceControl.notice.unsafeRepositories',
		'Error when Git refuses repositories beside the open ones because another user owns their folders; count is how many.',
	),
	noticeUpdateGit: message(
		'sourceControl.notice.updateGit',
		'Button on the old Git warnings that opens Git’s download page in the browser.',
	),
	noticeWindowsGit: message(
		'sourceControl.notice.windowsGit',
		'Warning that the Windows machine’s Git has known issues; version is what Git reports.',
	),
	openChange: message(
		'sourceControl.actions.openChange',
		'Menu item and title button that opens a change’s diff.',
	),
	openFile: message(
		'sourceControl.actions.openFile',
		'Row button and menu item that opens a change’s file from the working tree in the editor.',
	),
	openHeadFile: message(
		'sourceControl.actions.openHeadFile',
		'Menu item that opens, read-only, the version a change’s diff compares against.',
	),
	openWorktree: message(
		'sourceControl.actions.openWorktree',
		'Title of the command that opens a worktree in a Workspace of its own.',
	),
	parentRepositoriesPlaceholder: message(
		'sourceControl.parentRepositories.placeholder',
		'Placeholder of the quick pick that lists the repositories found in parent folders.',
	),
	parentRepositoriesTitle: message(
		'sourceControl.parentRepositories.title',
		'Title of the quick pick that opens repositories found in parent folders.',
	),
	permanentConfirm: message(
		'sourceControl.discard.permanent.confirm',
		'Button that deletes permanently the untracked files the trash could not take. {count} is how many files.',
	),
	permanentDescription: message(
		'sourceControl.discard.permanent.description',
		'Explanation under the question to delete permanently the untracked files the trash could not take.',
	),
	permanentTitle: message(
		'sourceControl.discard.permanent.title',
		'Question when the trash could not take untracked files being discarded. {os} is the operating system of the machine holding them.',
	),
	progress: message(
		'sourceControl.progress.label',
		'Accessible name of the line at the top of Source Control that runs while Git works.',
	),
	promptHostKeyQuestion: message(
		'sourceControl.prompt.hostKeyQuestion',
		'Placeholder of the yes-or-no pick when ssh asks whether to trust a host’s key it has not seen.',
	),
	promptHostKeyTitle: message(
		'sourceControl.prompt.hostKeyTitle',
		'Title above the yes-or-no answers to ssh’s host key question; host and fingerprint are as ssh named them.',
	),
	promptNo: message(
		'sourceControl.prompt.no',
		'Answer to ssh’s host key question that declines the host, as ssh’s own “no”.',
	),
	promptPassphrase: message(
		'sourceControl.prompt.passphrase',
		'Placeholder of the masked field asking for an SSH key’s passphrase.',
	),
	promptRemote: message(
		'sourceControl.prompt.remote',
		'Line below the field asking for a username or password Git needs; remote is the address Git named.',
	),
	promptSshKey: message(
		'sourceControl.prompt.sshKey',
		'Line below the passphrase field; file is the path of the key ssh named.',
	),
	promptYes: message(
		'sourceControl.prompt.yes',
		'Answer to ssh’s host key question that trusts the host, as ssh’s own “yes”.',
	),
	publish: message('sourceControl.actions.publish', 'Title of the Publish Branch Action.'),
	pull: message('sourceControl.actions.pull', 'Title of the Pull Action.'),
	pullFrom: message('sourceControl.actions.pullFrom', 'Title of the Pull from Action.'),
	pullPushMenu: message(
		'sourceControl.menu.pullPush',
		'Submenu of More Actions that pulls, pushes, syncs and fetches.',
	),
	pullRebase: message('sourceControl.actions.pullRebase', 'Title of the Pull (Rebase) Action.'),
	push: message('sourceControl.actions.push', 'Title of the Push Action.'),
	pushTags: message('sourceControl.actions.pushTags', 'Title of the Push Tags Action.'),
	pushTo: message('sourceControl.actions.pushTo', 'Title of the Push to Action.'),
	questionCancel: message(
		'sourceControl.question.cancel',
		'Button that cancels one of Source Control’s questions.',
	),
	quickDiffBase: message(
		'sourceControl.quickDiff.base',
		'Name of the picker of the version that the peek at a change compares the file with, as VS Code’s Switch Quick Diff Base.',
	),
	quickDiffDetail: message(
		'sourceControl.quickDiff.detail',
		'Beside the file’s name in the peek at a change: which of the changes it shows.',
	),
	quickDiffDetailOf: message(
		'sourceControl.quickDiff.detailOf',
		'Beside the file’s name in the peek at a change: the version it is against, and which of the changes it shows. {label} is the version’s name.',
	),
	quickDiffIndex: message(
		'sourceControl.quickDiff.index',
		'The staged changes of a file, as VS Code’s Quick Diff names them.',
	),
	quickDiffWorkingTree: message(
		'sourceControl.quickDiff.workingTree',
		'The changes of a file that are not staged, as VS Code’s Quick Diff names them.',
	),
	rangesWithoutChanges: message(
		'sourceControl.ranges.withoutChanges',
		'Notice when Stage, Unstage or Revert Selected Ranges finds no change in the editor’s selections.',
	),
	rebase: message('sourceControl.actions.rebase', 'Title of the Rebase Branch Action.'),
	rebaseAbort: message('sourceControl.actions.rebaseAbort', 'Title of the Abort Rebase Action.'),
	rebasePick: message(
		'sourceControl.branch.rebasePick',
		'Placeholder of the Rebase Branch picker.',
	),
	rebaseUpstream: message(
		'sourceControl.branch.rebaseUpstream',
		'Description of the upstream branch in the Rebase Branch picker.',
	),
	refRemoteBranchAt: message(
		'sourceControl.refs.remoteBranchAt',
		'Description of a remote branch in a reference picker; the commit is abbreviated.',
	),
	refresh: message(
		'sourceControl.actions.refresh',
		'Title of the Action that reads a repository’s changes again, as VS Code’s Refresh.',
	),
	refsBranches: message(
		'sourceControl.refs.branches',
		'Separator of a reference picker above the local branches.',
	),
	refsRemoteBranches: message(
		'sourceControl.refs.remoteBranches',
		'Separator of a reference picker above the remote branches.',
	),
	refsTags: message('sourceControl.refs.tags', 'Separator of a reference picker above the tags.'),
	refTagAt: message(
		'sourceControl.refs.tagAt',
		'Description of a tag in a reference picker; the commit is abbreviated.',
	),
	remoteAddButton: message(
		'sourceControl.remote.addButton',
		'Button of the notice that there is no remote to push to, which adds one.',
	),
	remoteAddFromUrl: message(
		'sourceControl.remote.addFromUrl',
		'Item that adds a remote from the URL typed, which describes it.',
	),
	remoteAddNew: message(
		'sourceControl.remote.addNew',
		'Item of the Publish Branch and Push to pickers that adds a remote.',
	),
	remoteConfirmSync: message(
		'sourceControl.remote.confirmSync',
		'Question before a sync; remote and branch name the upstream.',
	),
	remoteFetchAll: message(
		'sourceControl.remote.fetchAll',
		'Fetch picker item that fetches every remote.',
	),
	remoteFetchNoRemotes: message(
		'sourceControl.remote.fetchNoRemotes',
		'Warning when a fetch finds no remote.',
	),
	remoteFetchPick: message(
		'sourceControl.remote.fetchPick',
		'Placeholder of the remote picker a fetch shows.',
	),
	remoteMenu: message(
		'sourceControl.menu.remote',
		'Submenu of More Actions with the commands of remotes.',
	),
	remoteName: message(
		'sourceControl.remote.name',
		'Placeholder of the field that asks for a remote’s name.',
	),
	remoteNameExists: message(
		'sourceControl.remote.nameExists',
		'Why the name typed for a remote cannot be used.',
	),
	remoteNameInvalid: message(
		'sourceControl.remote.nameInvalid',
		'Why the name typed for a remote cannot be used.',
	),
	remoteNamePrompt: message(
		'sourceControl.remote.namePrompt',
		'Prompt of the field that asks for a remote’s name.',
	),
	remoteNone: message('sourceControl.remote.none', 'Told when there is no remote to remove.'),
	remoteOk: message('sourceControl.remote.ok', 'Answer that goes ahead with a sync or publish.'),
	remoteOkDontAskAgain: message(
		'sourceControl.remote.okDontAskAgain',
		'Answer that publishes and stops asking for the run.',
	),
	remoteOkDontShowAgain: message(
		'sourceControl.remote.okDontShowAgain',
		'Answer that syncs and stops asking before syncs.',
	),
	remotePublishNoRemotes: message(
		'sourceControl.remote.publishNoRemotes',
		'Warning when a publish finds no remote.',
	),
	remotePublishPick: message(
		'sourceControl.remote.publishPick',
		'Placeholder of the remote picker a publish shows; branch is the current branch.',
	),
	remotePublishQuestion: message(
		'sourceControl.remote.publishQuestion',
		'Question when a push finds no upstream; branch is the current branch.',
	),
	remotePullFromBranch: message(
		'sourceControl.remote.pullFromBranch',
		'Placeholder of the Pull from picker of branches.',
	),
	remotePullFromRemote: message(
		'sourceControl.remote.pullFromRemote',
		'Placeholder of the Pull from picker of remotes.',
	),
	remotePullNoRemotes: message(
		'sourceControl.remote.pullNoRemotes',
		'Warning when a pull finds no remote.',
	),
	remotePushDetached: message(
		'sourceControl.remote.pushDetached',
		'Warning when a push finds no branch checked out.',
	),
	remotePushNoRemotes: message(
		'sourceControl.remote.pushNoRemotes',
		'Warning when a push finds no remote.',
	),
	remoteRebased: message(
		'sourceControl.remote.rebased',
		'Warning before a pull into a branch that looks rebased; branch is the current branch.',
	),
	remoteRebasedAlways: message(
		'sourceControl.remote.rebasedAlways',
		'Answer that pulls and stops warning that branches look rebased.',
	),
	remoteRebasedDont: message(
		'sourceControl.remote.rebasedDont',
		'Answer that leaves a branch that looks rebased without its pull.',
	),
	remoteRebasedPull: message(
		'sourceControl.remote.rebasedPull',
		'Answer that pulls into a branch that looks rebased.',
	),
	remoteRemovePick: message(
		'sourceControl.remote.removePick',
		'Placeholder of the Remove Remote picker.',
	),
	remoteUrl: message(
		'sourceControl.remote.url',
		'Placeholder of the field that asks for a remote’s URL.',
	),
	removeRemote: message('sourceControl.actions.removeRemote', 'Title of the Remove Remote Action.'),
	renameBranch: message('sourceControl.actions.renameBranch', 'Title of the Rename Branch Action.'),
	repositories: message(
		'sourceControl.repositories.label',
		'Title of the section that lists the Workspace’s Git repositories with their branches.',
	),
	repositoryLabel: message(
		'sourceControl.repository.label',
		'Accessible name of a repository row. {name} is the repository folder’s name; Git is the provider.',
	),
	repositoryPickerAll: message(
		'sourceControl.repositoryPicker.all',
		'Quick pick item that chooses every repository listed above it.',
	),
	repositoryPickerPlaceholder: message(
		'sourceControl.repositoryPicker.placeholder',
		'Placeholder of the picker that asks which repository a command runs in.',
	),
	repositoryTitle: message(
		'sourceControl.repository.title',
		'Hover text of a repository row. {path} is the repository’s whole path.',
	),
	restoreCommitTemplate: message(
		'sourceControl.actions.restoreCommitTemplate',
		'Action that fills the commit input with the text of Git’s commit.template file.',
	),
	restoreConfirm: message(
		'sourceControl.discard.restore.confirm',
		'Button that restores the deleted files the question names. {count} is how many files.',
	),
	restoreDescription: message(
		'sourceControl.discard.restore.description',
		'Explanation under the question before restoring deleted files. {count} is how many files.',
	),
	restoreTitle: message(
		'sourceControl.discard.restore.title',
		'Question before restoring deleted tracked files from the index. {count} is how many files; {name} is the file’s name when there is one.',
	),
	revertChange: message(
		'sourceControl.actions.revertChange',
		'Action that undoes the change that the peek in a file’s editor shows, as VS Code’s Revert Change.',
	),
	revertSelectedRanges: message(
		'sourceControl.actions.revertSelectedRanges',
		'Action that undoes the changes the editor’s selections touch, as VS Code’s Revert Selected Ranges.',
	),
	section: message(
		'sourceControl.section.label',
		'Accessible name of a section header. {name} is the section title.',
	),
	selectMultipleRepositories: message(
		'sourceControl.actions.selectMultipleRepositories',
		'Repositories menu item that has Changes show as many repositories as the list selects.',
	),
	selectSingleRepository: message(
		'sourceControl.actions.selectSingleRepository',
		'Repositories menu item that has Changes show one repository at a time.',
	),
	showGitOutput: message(
		'sourceControl.actions.showGitOutput',
		'Last row of Git’s menus, which opens the Git Output tab, as VS Code’s Show Git Output.',
	),
	showNextChange: message(
		'sourceControl.actions.showNextChange',
		'Action that shows the next change of the editor’s file in a peek, as VS Code’s Show Next Change.',
	),
	showPreviousChange: message(
		'sourceControl.actions.showPreviousChange',
		'Action that shows the previous change of the editor’s file in a peek, as VS Code’s Show Previous Change.',
	),
	smartCommitAlways: message(
		'sourceControl.smartCommit.always',
		'Answer that stages every change now and turns smart commit on.',
	),
	smartCommitNever: message(
		'sourceControl.smartCommit.never',
		'Answer that commits nothing and stops suggesting smart commit.',
	),
	smartCommitPlaceholder: message(
		'sourceControl.smartCommit.placeholder',
		'The question a commit asks when nothing is staged.',
	),
	smartCommitTitle: message(
		'sourceControl.smartCommit.title',
		'Title of the question a commit asks when nothing is staged.',
	),
	smartCommitYes: message(
		'sourceControl.smartCommit.yes',
		'Answer that stages every change for this commit.',
	),
	sortByName: message(
		'sourceControl.actions.sortByName',
		'View & Sort menu item that lists changes by file name.',
	),
	sortByPath: message(
		'sourceControl.actions.sortByPath',
		'View & Sort menu item that lists changes by path.',
	),
	sortByStatus: message(
		'sourceControl.actions.sortByStatus',
		'View & Sort menu item that lists changes by status.',
	),
	sortRepositoriesByDiscoveryTime: message(
		'sourceControl.actions.sortRepositoriesByDiscoveryTime',
		'Repositories menu item that lists repositories in the order they were found.',
	),
	sortRepositoriesByName: message(
		'sourceControl.actions.sortRepositoriesByName',
		'Repositories menu item that lists repositories by the name of their folder.',
	),
	sortRepositoriesByPath: message(
		'sourceControl.actions.sortRepositoriesByPath',
		'Repositories menu item that lists repositories by path.',
	),
	stage: message(
		'sourceControl.actions.stage',
		'Action and row button that stage the chosen files’ changes, as VS Code’s Stage Changes.',
	),
	stageAll: message(
		'sourceControl.actions.stageAll',
		'Action and button on the Changes group that stage every change in it, as VS Code’s Stage All Changes.',
	),
	stageAllMerge: message(
		'sourceControl.actions.stageAllMerge',
		'Action that stages every file of a repository’s Merge Changes.',
	),
	stageChange: message(
		'sourceControl.actions.stageChange',
		'Action that stages the change that the peek in a file’s editor shows, as VS Code’s Stage Change.',
	),
	stageSelectedRanges: message(
		'sourceControl.actions.stageSelectedRanges',
		'Action that stages the changes the editor’s selections touch, as VS Code’s Stage Selected Ranges.',
	),
	stash: message('sourceControl.actions.stash', 'Title of the Stash Action.'),
	stashAnyway: message(
		'sourceControl.stash.anyway',
		'Answer that stashes without the unsaved changes.',
	),
	stashApply: message('sourceControl.actions.stashApply', 'Title of the Apply Stash Action.'),
	stashApplyEditor: message(
		'sourceControl.actions.stashApplyEditor',
		'Title of the Apply Stash button of a shown stash.',
	),
	stashApplyLatest: message(
		'sourceControl.actions.stashApplyLatest',
		'Title of the Apply Latest Stash Action.',
	),
	stashApplyPick: message(
		'sourceControl.stash.applyPick',
		'Placeholder of the Apply Stash picker.',
	),
	stashDrop: message('sourceControl.actions.stashDrop', 'Title of the Drop Stash Action.'),
	stashDropAll: message(
		'sourceControl.actions.stashDropAll',
		'Title of the Drop All Stashes Action.',
	),
	stashDropAllQuestion: message(
		'sourceControl.stash.dropAllQuestion',
		'Question before dropping every stash.',
	),
	stashDropEditor: message(
		'sourceControl.actions.stashDropEditor',
		'Title of the Drop Stash button of a shown stash.',
	),
	stashDropPick: message('sourceControl.stash.dropPick', 'Placeholder of the Drop Stash picker.'),
	stashDropQuestion: message(
		'sourceControl.stash.dropQuestion',
		'Question before dropping a stash.',
	),
	stashDropYes: message('sourceControl.stash.dropYes', 'Answer that drops stashes.'),
	stashIncludeUntracked: message(
		'sourceControl.actions.stashIncludeUntracked',
		'Title of the Stash (Include Untracked) Action.',
	),
	stashMenu: message(
		'sourceControl.menu.stash',
		'Submenu of More Actions with the commands of stashes.',
	),
	stashMessage: message(
		'sourceControl.stash.message',
		'Placeholder of the field that asks for a stash’s message.',
	),
	stashMessagePrompt: message(
		'sourceControl.stash.messagePrompt',
		'Prompt of the field that asks for a stash’s message.',
	),
	stashNoCommit: message(
		'sourceControl.stash.noCommit',
		'Told when a repository without commits cannot stash.',
	),
	stashNone: message(
		'sourceControl.stash.none',
		'Item of a stash picker while the repository has none.',
	),
	stashNoneLatest: message('sourceControl.stash.noneLatest', 'Told when there is no latest stash.'),
	stashNothing: message('sourceControl.stash.nothing', 'Told when there is nothing to stash.'),
	stashNothingStaged: message(
		'sourceControl.stash.nothingStaged',
		'Told when nothing is staged to stash.',
	),
	stashPop: message('sourceControl.actions.stashPop', 'Title of the Pop Stash Action.'),
	stashPopLatest: message(
		'sourceControl.actions.stashPopLatest',
		'Title of the Pop Latest Stash Action.',
	),
	stashPopPick: message('sourceControl.stash.popPick', 'Placeholder of the Pop Stash picker.'),
	stashSaveAll: message(
		'sourceControl.stash.saveAll',
		'Answer that saves the unsaved files and stashes.',
	),
	stashStaged: message('sourceControl.actions.stashStaged', 'Title of the Stash Staged Action.'),
	stashUnsaved: message(
		'sourceControl.stash.unsaved',
		'Question before stashing while files have unsaved changes.',
	),
	stashUnsavedDetail: message(
		'sourceControl.stash.unsavedDetail',
		'What the question before stashing with unsaved files asks.',
	),
	stashView: message('sourceControl.actions.stashView', 'Title of the View Stash Action.'),
	stashViewPick: message('sourceControl.stash.viewPick', 'Placeholder of the View Stash picker.'),
	stashViewTitle: message(
		'sourceControl.stash.viewTitle',
		'Title of the tab that shows a stash’s changes.',
	),
	statusAddedByThem: message('sourceControl.status.addedByThem', 'Hover text of a Git status.'),
	statusAddedByUs: message('sourceControl.status.addedByUs', 'Hover text of a Git status.'),
	statusBothAdded: message('sourceControl.status.bothAdded', 'Hover text of a Git status.'),
	statusBothDeleted: message('sourceControl.status.bothDeleted', 'Hover text of a Git status.'),
	statusBothModified: message('sourceControl.status.bothModified', 'Hover text of a Git status.'),
	statusDeleted: message('sourceControl.status.deleted', 'Hover text of a Git status.'),
	statusDeletedByThem: message('sourceControl.status.deletedByThem', 'Hover text of a Git status.'),
	statusDeletedByUs: message('sourceControl.status.deletedByUs', 'Hover text of a Git status.'),
	statusIgnored: message('sourceControl.status.ignored', 'Hover text of a Git status.'),
	statusIndexAdded: message('sourceControl.status.indexAdded', 'Hover text of a Git status.'),
	statusIndexCopied: message('sourceControl.status.indexCopied', 'Hover text of a Git status.'),
	statusIndexDeleted: message('sourceControl.status.indexDeleted', 'Hover text of a Git status.'),
	statusIndexModified: message('sourceControl.status.indexModified', 'Hover text of a Git status.'),
	statusIndexRenamed: message('sourceControl.status.indexRenamed', 'Hover text of a Git status.'),
	statusIntentToAdd: message('sourceControl.status.intentToAdd', 'Hover text of a Git status.'),
	statusIntentToRename: message(
		'sourceControl.status.intentToRename',
		'Hover text of a Git status.',
	),
	statusModified: message('sourceControl.status.modified', 'Hover text of a Git status.'),
	statusSubmodule: message(
		'sourceControl.status.submodule',
		'Hover text of a submodule’s folder in the Explorer.',
	),
	statusTypeChanged: message('sourceControl.status.typeChanged', 'Hover text of a Git status.'),
	statusUntracked: message('sourceControl.status.untracked', 'Hover text of a Git status.'),
	sync: message('sourceControl.actions.sync', 'Title of the Sync Action.'),
	syncBoth: message(
		'sourceControl.sync.both',
		'Text of the sync control: commits to pull, then commits to push.',
	),
	syncCheckingOut: message(
		'sourceControl.sync.checkingOut',
		'Hover text of the sync control while a checkout runs, which disables it.',
	),
	syncCommitting: message(
		'sourceControl.sync.committing',
		'Hover text of the sync control while a commit runs, which disables it.',
	),
	syncIncoming: message(
		'sourceControl.sync.incoming',
		'Text of the sync control when the remote cannot be pushed to: commits to pull.',
	),
	syncPublish: message(
		'sourceControl.sync.publish',
		'Hover text of the control that pushes a branch without an upstream and sets one.',
	),
	syncPull: message(
		'sourceControl.sync.pull',
		'Hover text of the sync control. {upstream} is the upstream branch, such as origin/main.',
	),
	syncPullAndPush: message(
		'sourceControl.sync.pullAndPush',
		'Hover text of the sync control. {upstream} is the upstream branch, such as origin/main.',
	),
	syncPush: message(
		'sourceControl.sync.push',
		'Hover text of the sync control. {upstream} is the upstream branch, such as origin/main.',
	),
	syncSynchronize: message(
		'sourceControl.sync.synchronize',
		'Hover text of the sync control when the branch is even with its upstream.',
	),
	syncSyncing: message(
		'sourceControl.sync.syncing',
		'Hover text of the sync control while a fetch, pull, push or sync runs.',
	),
	tagDeletePick: message('sourceControl.tag.deletePick', 'Placeholder of the Delete Tag picker.'),
	tagDeleteRemoteFrom: message(
		'sourceControl.tag.deleteRemoteFrom',
		'Placeholder of the picker of the remote to delete a tag from.',
	),
	tagDeleteRemotePick: message(
		'sourceControl.tag.deleteRemotePick',
		'Placeholder of the Delete Remote Tag picker.',
	),
	tagMessage: message(
		'sourceControl.tag.message',
		'Placeholder of the field that asks for a tag’s message.',
	),
	tagMessagePrompt: message(
		'sourceControl.tag.messagePrompt',
		'Prompt of the field that asks for a tag’s message.',
	),
	tagName: message(
		'sourceControl.tag.name',
		'Placeholder of the field that asks for a tag’s name.',
	),
	tagNamePrompt: message(
		'sourceControl.tag.namePrompt',
		'Prompt of the field that asks for a tag’s name.',
	),
	tagNone: message(
		'sourceControl.tag.none',
		'Item of the Delete Tag picker while the repository has none.',
	),
	tagRemoteAt: message(
		'sourceControl.tag.remoteAt',
		'Description of a remote’s tag in a picker; the commit is abbreviated.',
	),
	tagRemoteNone: message(
		'sourceControl.tag.remoteNone',
		'Item of the Delete Remote Tag picker while the remote has no tags.',
	),
	tagsMenu: message(
		'sourceControl.menu.tags',
		'Submenu of More Actions with the commands of tags.',
	),
	toggleQuickDiffFocus: message(
		'sourceControl.actions.toggleQuickDiffFocus',
		'Action that moves the keys between a file’s editor and the peek at a change in it.',
	),
	toggleRepository: message(
		'sourceControl.actions.toggleRepository',
		'Title of the Action that shows a repository in the Changes section or hides it there.',
	),
	timelineCommitTitle: message(
		'sourceControl.timeline.commitTitle',
		'Title of the tab that lists a commit’s changes: its short hash and the first line of its message, as VS Code writes it.',
	),
	timelineCompareTitle: message(
		'sourceControl.timeline.compareTitle',
		'Title of a diff of two versions of a file from the timeline: each side’s own title, as VS Code writes it.',
	),
	timelineCompareWithSelected: message(
		'sourceControl.timeline.compareWithSelected',
		'Context menu command of a commit in a file’s timeline that opens a diff of the commit chosen with Select for Compare and this one, as VS Code names it.',
	),
	timelineCopyHash: message(
		'sourceControl.timeline.copyHash',
		'Context menu command and button that copies a commit’s whole hash, as VS Code names it.',
	),
	timelineCopyMessage: message(
		'sourceControl.timeline.copyMessage',
		'Context menu command that copies a commit’s whole message, as VS Code names it.',
	),
	timelineDate: message(
		'sourceControl.timeline.date',
		'When a commit was made, in its details: how long ago, then the date and time.',
	),
	timelineDeletions: message(
		'sourceControl.timeline.deletions',
		'How many lines a commit deleted, in its details, as VS Code writes it.',
	),
	timelineDescription: message(
		'sourceControl.timeline.description',
		'What the timeline of a Workspace with several repositories says beside a commit: its repository’s name and its author.',
	),
	timelineDiffTitle: message(
		'sourceControl.timeline.diffTitle',
		'Title of a diff of a file’s versions in two commits: the file’s name with each commit’s short hash, as VS Code writes it.',
	),
	timelineFilesChanged: message(
		'sourceControl.timeline.filesChanged',
		'How many files a commit changed, in its details, as VS Code writes it.',
	),
	timelineInsertions: message(
		'sourceControl.timeline.insertions',
		'How many lines a commit inserted, in its details, as VS Code writes it.',
	),
	timelineOpenChanges: message(
		'sourceControl.timeline.openChanges',
		'Context menu command of a commit in a file’s timeline that opens a diff of the file’s version before it and in it, as VS Code names it.',
	),
	timelineOpenCommit: message(
		'sourceControl.timeline.openCommit',
		'Context menu command and button that opens a list of everything a commit changed, as VS Code names it.',
	),
	timelineOpenOnGitHub: message(
		'sourceControl.timeline.openOnGitHub',
		'Context menu command that opens a commit’s page on GitHub in the browser, as VS Code names it.',
	),
	timelineSelectForCompare: message(
		'sourceControl.timeline.selectForCompare',
		'Context menu command that keeps a commit of a file’s timeline as the left side of the next Compare with Selected, as VS Code names it.',
	),
	timelineSource: message(
		'sourceControl.timeline.source',
		'Name of the timeline’s source of commits, in its filter menu, as VS Code names it.',
	),
	timelineVersionTitle: message(
		'sourceControl.timeline.versionTitle',
		'One side of a diff’s title: the file’s name with its commit’s short hash, as VS Code writes it.',
	),
	timelineWriteToAuthor: message(
		'sourceControl.timeline.writeToAuthor',
		'Title of the Action that writes mail to a commit’s author, which the author’s name in a commit’s details runs.',
	),
	timelineYou: message(
		'sourceControl.timeline.you',
		'Stands for the author of changes that are not committed yet, in their details, as VS Code writes it.',
	),
	tree: message('sourceControl.tree.label', 'Accessible name of the Changes tree.'),
	undoCommit: message('sourceControl.actions.undoCommit', 'Title of the Undo Last Commit Action.'),
	undoCommitNoHead: message(
		'sourceControl.branch.undoCommitNoHead',
		'Warning when Undo Last Commit finds no commit.',
	),
	undoMergeCommit: message(
		'sourceControl.branch.undoMergeCommit',
		'Question before undoing a merge commit.',
	),
	undoMergeCommitYes: message(
		'sourceControl.branch.undoMergeCommitYes',
		'Answer that undoes a merge commit.',
	),
	unsafeRepositoriesPlaceholder: message(
		'sourceControl.unsafeRepositories.placeholder',
		'Placeholder of the quick pick that lists repositories Git refuses as unsafe.',
	),
	unsafeRepositoriesTitle: message(
		'sourceControl.unsafeRepositories.title',
		'Title of the quick pick that marks unsafe repositories as safe and opens them.',
	),
	unstage: message(
		'sourceControl.actions.unstage',
		'Action and row button that unstage the chosen files’ changes, as VS Code’s Unstage Changes.',
	),
	unstageAll: message(
		'sourceControl.actions.unstageAll',
		'Action and button on the Staged Changes group that unstage every change in it, as VS Code’s Unstage All Changes.',
	),
	unstageSelectedRanges: message(
		'sourceControl.actions.unstageSelectedRanges',
		'Action that unstages the changes the diff’s selections touch, as VS Code’s Unstage Selected Ranges.',
	),
	viewAndSort: message(
		'sourceControl.actions.viewAndSort',
		'Title menu that switches the list and tree views and the sort order.',
	),
	viewAsList: message(
		'sourceControl.actions.viewAsList',
		'View & Sort menu item that lists changes flat, with folder paths.',
	),
	viewAsTree: message(
		'sourceControl.actions.viewAsTree',
		'View & Sort menu item that nests changes under their folders.',
	),
	viewChanges: message(
		'sourceControl.actions.viewChanges',
		'Button on the Changes group that opens its changes in one multi-diff tab.',
	),
	viewStagedChanges: message(
		'sourceControl.actions.viewStagedChanges',
		'Button on the Staged Changes group that opens its changes in one multi-diff tab.',
	),
	welcomeClosedRepositories: message(
		'sourceControl.welcome.closedRepositories',
		'Shown in Source Control when only repositories the person closed were found.',
	),
	welcomeInitialize: message(
		'sourceControl.welcome.initialize',
		'Button that runs git init in the open folder.',
	),
	welcomeManageUnsafe: message(
		'sourceControl.welcome.manageUnsafe',
		'Button that lets the person mark unsafe repositories as safe in their global Git configuration.',
	),
	welcomeMissingGitDownloadLinux: message(
		'sourceControl.welcome.missingGit.downloadLinux',
		'Button that opens Git’s download page for Linux.',
	),
	welcomeMissingGitDownloadMac: message(
		'sourceControl.welcome.missingGit.downloadMac',
		'Button that opens Git’s download page for macOS.',
	),
	welcomeMissingGitDownloadWindows: message(
		'sourceControl.welcome.missingGit.downloadWindows',
		'Button that opens Git’s download page for Windows.',
	),
	welcomeMissingGitLinux: message(
		'sourceControl.welcome.missingGit.linux',
		'Shown above the Linux download button when the machine has no usable Git.',
	),
	welcomeMissingGitRemote: message(
		'sourceControl.welcome.missingGit.remote',
		'Shown when another machine holding the files has no usable Git.',
	),
	welcomeNoDirectory: message(
		'sourceControl.welcome.noDirectory',
		'Shown in Source Control when the Workspace has no current directory.',
	),
	welcomeNoRepository: message(
		'sourceControl.welcome.noRepository',
		'Shown in Source Control when the open folder holds no Git repository.',
	),
	welcomeOpenRepository: message(
		'sourceControl.welcome.openRepository',
		'Button that opens the Git repositories found in parent folders.',
	),
	welcomeParentRepositories: message(
		'sourceControl.welcome.parentRepositories',
		'Shown in Source Control when repositories above the open folder wait for the person’s consent.',
	),
	welcomeReopenClosed: message(
		'sourceControl.welcome.reopenClosed',
		'Button that reopens repositories the person closed.',
	),
	welcomeScanning: message(
		'sourceControl.welcome.scanning',
		'Shown in Source Control until the first search for repositories answers.',
	),
	welcomeUnsafeRepositories: message(
		'sourceControl.welcome.unsafeRepositories',
		'Shown in Source Control when Git refuses repositories owned by another user.',
	),
	worktreeBranchUsed: message(
		'sourceControl.worktree.branchUsed',
		'Error when a branch to check out is checked out in another worktree.',
	),
	worktreesMenu: message(
		'sourceControl.menu.worktrees',
		'Title of the Git menu’s submenu of worktree commands.',
	),
});
