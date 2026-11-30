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
	badge: message(
		'sourceControl.badge',
		'Hover text of the count on the Source Control toggle: every change of every shown repository.',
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
	changeTitle: message(
		'sourceControl.changeTitle',
		'Title of a change’s tab: the file’s name, then the version or state it shows.',
	),
	changes: message(
		'sourceControl.changes.label',
		'Title of the section that lists the repositories’ changes, as VS Code’s Changes view.',
	),
	checkoutCommitting: message(
		'sourceControl.checkout.committing',
		'Hover text of a repository’s branch while a commit runs. {head} is the branch with its marks.',
	),
	checkoutRebasing: message(
		'sourceControl.checkout.rebasing',
		'A repository’s branch while a rebase stops in it. {head} is the branch with its marks.',
	),
	checkoutSyncing: message(
		'sourceControl.checkout.syncing',
		'Hover text of a repository’s branch while a sync runs. {head} is the branch with its marks.',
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
	deletePermanently: message(
		'sourceControl.actions.deletePermanently',
		'Action and confirmation button that delete untracked files the trash could not take, as VS Code’s Delete Permanently.',
	),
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
	errorPermissionDenied: message(
		'sourceControl.error.permissionDenied',
		'Git failed because the person may not change these files.',
	),
	errorPushRejected: message(
		'sourceControl.error.pushRejected',
		'Error when the remote rejects a push.',
	),
	errorTimeout: message(
		'sourceControl.error.timeout',
		'Git failed because the machine took too long to answer.',
	),
	errorUnavailable: message(
		'sourceControl.error.unavailable',
		'Git failed because the machine’s file service is not running.',
	),
	fetch: message('sourceControl.actions.fetch', 'Title of the Fetch Action.'),
	goToNextChange: message(
		'sourceControl.actions.goToNextChange',
		'Action that moves the editor’s cursor to the next change of its file, as VS Code’s Go to Next Change.',
	),
	goToPreviousChange: message(
		'sourceControl.actions.goToPreviousChange',
		'Action that moves the editor’s cursor to the previous change of its file, as VS Code’s Go to Previous Change.',
	),
	groupIndex: message('sourceControl.group.index', 'Group of changes added to the Git index.'),
	groupMerge: message('sourceControl.group.merge', 'Group of conflicted paths during a merge.'),
	groupWorkingTree: message(
		'sourceControl.group.workingTree',
		'Group of changes in the working tree, untracked files included.',
	),
	inputPlaceholder: message(
		'sourceControl.input.placeholder',
		"Placeholder of a repository's commit input, as VS Code words it; key is the Accept Input shortcut, branch the current branch or commit.",
	),
	inputPlaceholderNoBranch: message(
		'sourceControl.input.placeholderNoBranch',
		'Placeholder of a commit input in a repository without a HEAD; key is the Accept Input shortcut.',
	),
	inputTooManyChanges: message(
		'sourceControl.input.tooManyChanges',
		"Warning below a commit input while the repository's status stopped at its bound.",
	),
	inputValidationClose: message(
		'sourceControl.input.validationClose',
		"Button that hides the commit input's warning.",
	),
	moreActions: message(
		'sourceControl.actions.more',
		'Button on the Changes title that opens the menu of Source Control’s other Actions.',
	),
	multiDiffTitle: message(
		'sourceControl.multiDiffTitle',
		'Title of a group’s multi-diff tab: the provider, then the group.',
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
	noticeTooManyChanges: message(
		'sourceControl.notice.tooManyChanges',
		'Warning when a repository’s status stopped at its limit; path is the repository’s folder.',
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
	push: message('sourceControl.actions.push', 'Title of the Push Action.'),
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
	statusTypeChanged: message('sourceControl.status.typeChanged', 'Hover text of a Git status.'),
	statusUntracked: message('sourceControl.status.untracked', 'Hover text of a Git status.'),
	sync: message('sourceControl.actions.sync', 'Title of the Sync Action.'),
	syncBoth: message(
		'sourceControl.sync.both',
		'Text of the sync control: commits to pull, then commits to push.',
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
	toggleQuickDiffFocus: message(
		'sourceControl.actions.toggleQuickDiffFocus',
		'Action that moves the keys between a file’s editor and the peek at a change in it.',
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
});
