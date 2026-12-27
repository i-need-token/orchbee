import { defineMessages } from 'react-intl';

import { enUSGitGraphMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSGitGraphMessages);

/** The Git graph: its bar, its list, its branches and what it says of a commit. */
export const gitGraphMessages = defineMessages({
	againstParent: message(
		'gitGraph.details.againstParent',
		'Above the files a merge changed: which of its parents they are compared with, by its short hash; opens the choice.',
	),
	away: message(
		'gitGraph.list.away',
		'In place of the graph while the window has no connection to the machine that has the repository; `machine` is what the person calls it.',
	),
	awayConnect: message(
		'gitGraph.list.awayConnect',
		'Button beside “… isn’t connected” that connects the machine.',
	),
	awayConnecting: message(
		'gitGraph.list.awayConnecting',
		'In place of the graph, or above it, while the machine that has the repository is being connected.',
	),
	awayDeleted: message(
		'gitGraph.list.awayDeleted',
		'In place of the graph, or above it, once the person deleted the machine that has the repository from Orchbee.',
	),
	awayRead: message(
		'gitGraph.list.awayRead',
		'Strip above a graph that still shows what was read before the machine was disconnected.',
	),
	bar: message('gitGraph.bar.name', 'Accessible name of the bar above the graph.'),
	branchAhead: message(
		'gitGraph.branches.ahead',
		'Accessible name of the up arrow and number on a branch.',
	),
	branchAlso: message(
		'gitGraph.branches.also',
		'Button on a branch, while only some show, that shows its history beside theirs.',
	),
	branchBehind: message(
		'gitGraph.branches.behind',
		'Accessible name of the down arrow and number on a branch.',
	),
	branchElsewhere: message(
		'gitGraph.branches.elsewhere',
		'Button on a branch that another Workspace has checked out; it shows that Workspace.',
	),
	branchGone: message(
		'gitGraph.branches.gone',
		'Mark on a branch whose remote branch no longer exists.',
	),
	branchHead: message(
		'gitGraph.branches.head',
		'Row for a commit that is checked out without a branch.',
	),
	branchHide: message(
		'gitGraph.branches.hide',
		'Button on a branch or remote that leaves it out of the graph.',
	),
	branchMenuAlso: message(
		'gitGraph.branches.menuAlso',
		'Menu item of a branch, while only some show, that shows its history beside theirs.',
	),
	branchMenuHide: message(
		'gitGraph.branches.menuHide',
		'Menu item of a branch that leaves it out of the graph while every branch shows.',
	),
	branchMenuNotOnly: message(
		'gitGraph.branches.menuNotOnly',
		'Menu item of a branch picked out to show alone; after the last one every branch shows again.',
	),
	branchMenuOnly: message(
		'gitGraph.branches.menuOnly',
		'Menu item of a branch that shows only its history.',
	),
	branchMenuShow: message(
		'gitGraph.branches.menuShow',
		'Menu item of a branch left out of the graph that shows it again.',
	),
	branchNotOnly: message(
		'gitGraph.branches.notOnly',
		'Button on a branch picked out to show alone; after the last one every branch shows again.',
	),
	branchOnly: message('gitGraph.branches.only', 'Button on a branch that shows only its history.'),
	branchShow: message(
		'gitGraph.branches.show',
		'Button on a hidden branch or remote that shows it again.',
	),
	branches: message(
		'gitGraph.branches.name',
		'Name of the list of branches beside the graph, and of its group of local branches.',
	),
	branchesByName: message('gitGraph.branches.byName', 'Sorts branches by their names.'),
	branchesEmpty: message(
		'gitGraph.branches.empty',
		'The branch list of a repository that has no commit, and so no branch.',
	),
	branchesFilter: message(
		'gitGraph.branches.filter',
		'Placeholder of the field that filters the list of branches and tags.',
	),
	branchesLatest: message(
		'gitGraph.branches.latest',
		'Sorts branches by when they were last checked out or committed to.',
	),
	branchesMenu: message(
		'gitGraph.branches.menu',
		'Button beside the branch filter that opens how branches are sorted and what can be done with all of them.',
	),
	branchesMore: message(
		'gitGraph.branches.more',
		'Last row of a long group in the branch list that shows the rest.',
	),
	branchesNone: message('gitGraph.branches.none', 'The filter of the branch list matches nothing.'),
	branchesShow: message(
		'gitGraph.branches.toggle',
		'Button that shows or hides the list of branches beside the graph.',
	),
	branchesSort: message(
		'gitGraph.branches.sort',
		'Above the choice of how the branch list is sorted, in its menu.',
	),
	branchesStashes: message('gitGraph.branches.stashes', 'Group of stashes in the branch list.'),
	branchesTags: message('gitGraph.branches.tags', 'Group of tags in the branch list.'),
	children: message(
		'gitGraph.details.children',
		'Before the links to the commits made on a commit.',
	),
	chosenMore: message(
		'gitGraph.details.chosenMore',
		'After the first commits of a long selection, how many more are selected.',
	),
	columnAuthor: message(
		'gitGraph.list.author',
		'Column of who made each commit, and its row in the menus that turn columns on and off.',
	),
	columnCommit: message(
		'gitGraph.list.commit',
		'Column of each commit’s shortened hash, and its row in the menus that turn columns on and off.',
	),
	columnDate: message(
		'gitGraph.list.date',
		'Column of when each commit was made, and its row in the menus that turn columns on and off.',
	),
	columnMessage: message(
		'gitGraph.list.message',
		'Column of what each commit’s message says first.',
	),
	commits: message('gitGraph.list.name', 'Accessible name of the graph’s list of commits.'),
	committedBy: message(
		'gitGraph.details.committedBy',
		'Says who committed what someone else authored.',
	),
	compareFrom: message('gitGraph.details.from', 'Before the older side of a comparison.'),
	compareNow: message(
		'gitGraph.details.compareNow',
		'The newer side of a comparison of a commit with the working tree.',
	),
	compareSwap: message('gitGraph.details.swap', 'Button that turns a comparison around.'),
	compareTo: message('gitGraph.details.to', 'Before the newer side of a comparison.'),
	comparing: message('gitGraph.details.comparing', 'Heading of the comparison of two commits.'),
	copied: message(
		'gitGraph.details.copied',
		'Replaces the name of the button that copies a commit’s hash for a moment after it did.',
	),
	copyHash: message(
		'gitGraph.details.copyHash',
		'Button with a commit’s short hash that copies the whole one.',
	),
	copyPath: message('gitGraph.details.copyPath', 'Menu: copies the whole path of a file.'),
	copyRelativePath: message(
		'gitGraph.details.copyRelativePath',
		'Menu: copies the path of a file within the repository.',
	),
	details: message(
		'gitGraph.details.name',
		'Name of the part that says everything about the commit chosen.',
	),
	detailsActions: message(
		'gitGraph.details.actions',
		'Button in the details that opens the menu of what can be done with what is chosen.',
	),
	detailsBelow: message('gitGraph.details.below', 'Button that moves the details below the list.'),
	detailsBeside: message(
		'gitGraph.details.beside',
		'Button that moves the details beside the list.',
	),
	detailsClose: message(
		'gitGraph.details.close',
		'Button that closes the details of the chosen commit.',
	),
	dragCommits: message(
		'gitGraph.list.dragCommits',
		'Beside the pointer while several commits are dragged.',
	),
	empty: message('gitGraph.list.empty', 'Heading of the graph of a repository that has no commit.'),
	emptyHint: message('gitGraph.list.emptyHint', 'Text below “No commits yet”.'),
	failed: message(
		'gitGraph.list.failed',
		'Heading where the graph could not be read; what Git said follows.',
	),
	fetch: message(
		'gitGraph.bar.fetch',
		'Button that gets what is new from the remotes without changing any branch.',
	),
	fewerLabels: message(
		'gitGraph.list.fewerLabels',
		'Button after all branches and tags of a commit that has very many, which shows a few of them again.',
	),
	files: message('gitGraph.details.files', 'Heading above the files a commit changed.'),
	filesList: message(
		'gitGraph.details.filesList',
		'Button that shows the changed files without their folders.',
	),
	filesTree: message(
		'gitGraph.details.filesTree',
		'Button that shows the changed files in their folders.',
	),
	filterAfter: message(
		'gitGraph.find.after',
		'Search filter: the first day of the commits looked for.',
	),
	filterAuthor: message('gitGraph.find.author', 'Search filter: who made the commit.'),
	filterBefore: message(
		'gitGraph.find.before',
		'Search filter: the last day of the commits looked for.',
	),
	filterFile: message('gitGraph.find.file', 'Search filter: a file or folder the commit changed.'),
	findBusy: message(
		'gitGraph.find.busy',
		'A search of the history still runs and has found nothing so far.',
	),
	findClear: message('gitGraph.find.clear', 'Button that empties the search field.'),
	findCount: message(
		'gitGraph.find.count',
		'Which match shows of how many; a plus sign says that there are more.',
	),
	findFailed: message('gitGraph.find.failed', 'A search of the history could not run.'),
	findHidden: message(
		'gitGraph.find.hidden',
		'Says that a search also found commits that the graph leaves out now; a button shows them.',
	),
	findNext: message('gitGraph.find.next', 'Button that goes to the next commit a search found.'),
	findNone: message('gitGraph.find.none', 'A search found no commit.'),
	findOnly: message(
		'gitGraph.find.only',
		'Toggle in the search field: the graph leaves out every commit that does not match.',
	),
	findPrevious: message(
		'gitGraph.find.previous',
		'Button that goes to the commit found before this one.',
	),
	firstRelease: message(
		'gitGraph.details.firstRelease',
		'Names the oldest tag that has a commit, usually the release that shipped it.',
	),
	gone: message(
		'gitGraph.list.gone',
		'Shown by a graph whose repository the Workspace has no longer; `path` is its folder.',
	),
	limitEnd: message(
		'gitGraph.limits.end',
		'Accessible name of the button that removes one of the notes above the list; `limit` is the note.',
	),
	limitFold: message(
		'gitGraph.limits.fold',
		'Note above the list that merged commits are left out; it can be removed.',
	),
	limitHidden: message(
		'gitGraph.limits.hidden',
		'Note above the list that some branches are left out; it can be removed.',
	),
	limitOnly: message(
		'gitGraph.limits.only',
		'Note above the list that only commits show which match the search; it can be removed.',
	),
	limitOwn: message(
		'gitGraph.limits.own',
		'Note above the list that only commits show which the main branch lacks; it can be removed.',
	),
	limitRemotes: message(
		'gitGraph.limits.remotes',
		'Note above the list that remote branches are left out; it can be removed.',
	),
	linesChanged: message(
		'gitGraph.details.linesChanged',
		'Accessible name of the `+12 −4` beside a changed file.',
	),
	loadFailed: message(
		'gitGraph.loadFailed',
		'Where a graph would be when its code could not be loaded.',
	),
	loading: message('gitGraph.details.loading', 'While the details of a commit are read.'),
	madeOn: message('gitGraph.details.madeOn', 'Before the link to the commit a stash was made on.'),
	messageTruncated: message(
		'gitGraph.details.messageTruncated',
		'Below a very long commit message that was cut.',
	),
	moreLabels: message(
		'gitGraph.list.moreLabels',
		'Accessible name of the `+2` after a commit’s branches and tags, whose tooltip names the rest.',
	),
	notMerged: message(
		'gitGraph.details.notMerged',
		'Says that the main branch does not have a commit.',
	),
	notes: message('gitGraph.details.notes', 'Heading of the Git notes added to a commit.'),
	nothingShown: message(
		'gitGraph.list.nothingShown',
		'Heading where the chosen branches or settings leave no commit to show.',
	),
	older: message(
		'gitGraph.list.older',
		'Last line of a very long history that was not read whole.',
	),
	onlyAuthor: message(
		'gitGraph.details.onlyAuthor',
		'Button beside a commit’s author: the graph then shows only what this person made.',
	),
	onlyEnd: message(
		'gitGraph.list.onlyEnd',
		'Button below the heading that no commit matches, which brings every commit back.',
	),
	onlyNewest: message(
		'gitGraph.list.onlyNewest',
		'Last line of a list that shows only what a search found, where it found more than the list holds.',
	),
	onlyNone: message(
		'gitGraph.list.onlyNone',
		'Heading in place of the list where only matches show and there are none.',
	),
	open: message(
		'gitGraph.open',
		'Command and button that open a repository’s whole history as a graph in a tab.',
	),
	openAll: message(
		'gitGraph.details.openAll',
		'Button that opens every file’s changes in one tab.',
	),
	openChange: message(
		'gitGraph.details.openChange',
		'Menu: opens what a commit changed in a file.',
	),
	openFile: message('gitGraph.details.openFile', 'Menu: opens a changed file as it is now.'),
	openFileHistory: message(
		'gitGraph.details.fileHistory',
		'Menu: the graph then shows only the commits that changed the file.',
	),
	openFolderHistory: message(
		'gitGraph.details.folderHistory',
		'Menu: the graph then shows only the commits that changed something in the folder.',
	),
	openKeywordHistory: message(
		'gitGraph.openKeywordHistory',
		'What people who do not say graph call it. Action search finds Open Git Graph by it and never shows it.',
	),
	openKeywordLog: message(
		'gitGraph.openKeywordLog',
		'What the Git Graph extension of VS Code calls its command, with the Git command it stands for, written as people type it, without spaces between scripts. Action search finds Open Git Graph by it and never shows it.',
	),
	openNone: message('gitGraph.openNone', 'Why the command that opens the graph cannot run.'),
	openOutside: message(
		'gitGraph.openOutside',
		'Why the history of a file or folder cannot show in the graph.',
	),
	openPick: message(
		'gitGraph.openPick',
		'Placeholder of the list of repositories, when a Workspace has several and none is meant.',
	),
	openSourceControl: message(
		'gitGraph.details.openSourceControl',
		'Button that shows the view where changes are committed.',
	),
	openVersion: message(
		'gitGraph.details.openVersion',
		'Menu: opens a changed file as the commit left it.',
	),
	outdated: message(
		'gitGraph.list.outdated',
		'Strip above a graph that could not be read again and still shows what it had; what Git said follows.',
	),
	parents: message(
		'gitGraph.details.parents',
		'Before the links to the commits a commit was made on.',
	),
	publish: message(
		'gitGraph.bar.publish',
		'Button that sends a branch to the remote for the first time.',
	),
	pull: message(
		'gitGraph.bar.pull',
		'Button that brings the remote branch’s new commits into the current branch.',
	),
	pullCount: message(
		'gitGraph.bar.pullCount',
		'Accessible name of the pull button while the remote branch has new commits.',
	),
	push: message(
		'gitGraph.bar.push',
		'Button that sends the current branch’s new commits to its remote.',
	),
	pushCount: message(
		'gitGraph.bar.pushCount',
		'Accessible name of the push button while the current branch has commits its remote lacks.',
	),
	refresh: message(
		'gitGraph.view.refresh',
		'Button on the bar that reads the history again; a row of the view menu where the bar is too narrow for the button.',
	),
	repositoryNone: message(
		'gitGraph.repository.none',
		'Says that no repository in the menu of the repository switcher matches what is typed.',
	),
	repositorySearch: message(
		'gitGraph.repository.search',
		'Search field that heads the menu of the repository switcher where it lists many repositories.',
	),
	repositorySwitch: message(
		'gitGraph.repository.switch',
		'Accessible name of the button on the bar that names the repository the graph shows and opens the list of the others, and its tooltip where the button is an icon alone; {repository} is the folder name of the one shown.',
	),
	retry: message('gitGraph.list.retry', 'Button that reads the history once more after it failed.'),
	rowMenu: message(
		'gitGraph.list.menu',
		'Button on a row that opens the menu of what can be done with its commit.',
	),
	scopeAll: message('gitGraph.scope.all', 'Shows the history of every branch.'),
	scopeCurrent: message(
		'gitGraph.scope.current',
		'Shows only the history of the branch checked out, which the button names.',
	),
	scopeEnd: message(
		'gitGraph.scope.end',
		'Button on the chosen branch in the bar that ends showing only that one.',
	),
	scopeHead: message(
		'gitGraph.scope.head',
		'Shows only the history of the commit checked out, while no branch is.',
	),
	scopeName: message(
		'gitGraph.scope.name',
		'Accessible name of the choice of which branches’ history shows.',
	),
	scopeSome: message('gitGraph.scope.some', 'How many chosen branches’ history shows.'),
	search: message(
		'gitGraph.find.placeholder',
		'Placeholder of the field that searches the whole history.',
	),
	searchFilters: message(
		'gitGraph.find.filters',
		'Button in the search field that offers to search by author, file or date.',
	),
	searchHint: message(
		'gitGraph.find.name',
		'Accessible name of the field that searches the whole history.',
	),
	severalChosen: message(
		'gitGraph.details.several',
		'Heading while more than two commits are chosen.',
	),
	shallow: message(
		'gitGraph.list.shallow',
		'Last line of a history whose older part was never downloaded.',
	),
	showEverything: message(
		'gitGraph.find.showEverything',
		'Button that shows every branch again, for matches that were left out.',
	),
	showIn: message(
		'gitGraph.showIn',
		'Menu of a commit, file or folder: opens the graph at the commit, or with only the commits that changed the file or folder.',
	),
	showOlder: message(
		'gitGraph.list.showOlder',
		'Button beside the last line of a long history that reads the rest.',
	),
	stash: message('gitGraph.details.stash', 'Heading of the details of a stash.'),
	stashed: message('gitGraph.details.stashed', 'When a stash was made.'),
	title: message(
		'gitGraph.title',
		'Name of the view that draws a repository’s history as a graph, on its tab, its commands and its row in the New Tab menu.',
	),
	titleOf: message(
		'gitGraph.titleOf',
		'Accessible name of a graph, which names the folder of its repository, and the name of its tab where a Workspace has several repositories.',
	),
	uncommitted: message(
		'gitGraph.list.uncommitted',
		'The row above the commit checked out, for changes of files that no commit holds yet.',
	),
	uncommittedIn: message(
		'gitGraph.list.uncommittedIn',
		'A row for changes no commit holds yet in another working tree of the repository; `name` is its branch or folder.',
	),
	uncommittedTitle: message(
		'gitGraph.details.uncommitted',
		'Heading of the details of changes no commit holds yet.',
	),
	updating: message(
		'gitGraph.list.updating',
		'Accessible name of the line that moves above the graph while its history is read again.',
	),
	viewByBranch: message(
		'gitGraph.view.byBranch',
		'View menu: keeps the commits of a branch together.',
	),
	viewByDate: message('gitGraph.view.byDate', 'View menu: strictly by when commits were made.'),
	viewColumns: message(
		'gitGraph.view.columns',
		'Heading in the view menu above the columns of the list that can be turned on and off.',
	),
	viewCommits: message(
		'gitGraph.view.commits',
		'Heading in the view menu above what narrows down the commits shown.',
	),
	viewFold: message(
		'gitGraph.view.fold',
		'View menu: shows each merge as one row, without the commits it merged.',
	),
	viewMenu: message(
		'gitGraph.view.menu',
		'Button that opens the menu of what the graph shows and how it is sorted.',
	),
	viewNoRoom: message(
		'gitGraph.view.noRoom',
		'At the end of a column’s row in the menus that turn columns on and off: the column is on, but the list is too narrow to show it. A few plain words.',
	),
	viewOrder: message(
		'gitGraph.view.order',
		'Heading in the view menu above the two ways to sort the commits.',
	),
	viewOwn: message(
		'gitGraph.view.own',
		'View menu: shows only commits that are not in the main branch, which the text names.',
	),
	viewRemotes: message('gitGraph.view.remotes', 'View menu: whether the branches of remotes show.'),
	viewShow: message(
		'gitGraph.view.show',
		'Heading in the view menu above what the graph can show or leave out.',
	),
	viewStashes: message(
		'gitGraph.view.stashes',
		'View menu: whether stashes show as rows of the graph.',
	),
	viewTags: message('gitGraph.view.tags', 'View menu: whether tags show.'),
	viewWorktrees: message(
		'gitGraph.view.worktrees',
		'View menu: whether uncommitted changes in the repository’s other worktrees show as rows.',
	),
	worktree: message(
		'gitGraph.details.worktree',
		'Heading of the details of another worktree’s uncommitted changes.',
	),
	worktreeAt: message(
		'gitGraph.details.worktreeAt',
		'Where another worktree of the repository is.',
	),
	worktreeOpen: message(
		'gitGraph.details.worktreeOpen',
		'Button that shows the Workspace that stands in another worktree.',
	),
	worktreeOpenNew: message(
		'gitGraph.details.worktreeOpenNew',
		'Button that opens another worktree in a new Workspace.',
	),
});
