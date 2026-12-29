# Git graph

`src/git-graph/` shows one repository's whole history as a graph and lets a person work on it: read
what a commit changed, switch, merge, move branches, and take back what went wrong. It is what the
File Bar's tab kind `git-graph` shows, so it opens where files open and
[stands in a Panel](file-bar.md#files-in-panels) like any of them. Everything it knows of Git comes
through the `GitPort` of a session of the machine that holds the repository, and everything else
through its `GitGraphHost`; it knows neither the overlay nor the Workbench, which gives the overlay
its views (`workbench/file-bar-host/WorkbenchGitGraphs.ts`). A graph is one per repository in a
window, outlives its view, and stays as it was while no session serves the repository.

Where the session a graph reads through shows several repositories, the bar names the one shown and
lists the others as Source Control nests them. Choosing one changes the tab and opens no second
one: the tab is that repository's from then on, in its place, and a Panel's content follows it as it
follows a renamed file; a tab that shows that repository already comes forward instead. The three
graphs left last, whose tab closed or went on to another repository, stay with what they had read, up
to 32 MB together, so one that is opened again is as it was left. How a graph's view was set up stays
longer, as that is kept by repository.

VS Code's own graph of commits stays in Source Control as VS Code has it. This one is Orchbee's: its
look and behavior come from what people ask of such tools. The extension Git Graph
(`mhutchie/vscode-git-graph`) set that bar, but its license allows no derived work, so nobody who
works on this module reads its source.

## Reading the history

- **All of its shape at once.** The first read returns every reference and the names, parents and
  times of the newest 2,000 commits, the next one those of 200,000, and more only when someone goes
  further back. With the shape in the window, what one branch holds, how far two are apart, which
  branches have a commit and what a merge would bring are answered without Git, and the scroll bar
  tells the truth. Reading pages instead cost 350 ms for every 50 commits of VS Code's repository,
  where the names and parents of all of its 205,000 take 1.0–1.4 s.
- **Git's fastest order.** Git lists commits as it meets them, and `orderCommits` puts them in order,
  children first. `--topo-order` and `--date-order` make Git walk the whole history before its first
  line, 2.5 s there without a commit-graph file instead of 0.25 s.
- **Then only what changed.** A read names the state it goes on from, and the answer holds what
  differs; the client drops what no reference reaches any more. A fetch into that repository is then
  read in 0.25 s and under 1 KB instead of 11 MB.
- **Words by name.** Subjects, authors and dates are read for the rows in sight and a little beyond.
  A commit never changes, so what was read of one is kept, for the 20,000 read last.
- **Back where one was.** A commit's folds, chosen file and scroll places belong to that commit, and a
  comparison's to that comparison, as do the lists of labels someone had shown whole: the 48 looked at
  last keep theirs. The files read for the last 64 stay too, up to 50,000 of them. The changes not
  committed are read again behind the ones last known.
- **Finds soon, then all of them.** To find the commits that changed a file by part of its path, Git
  opens every folder each commit changed: 45 s for the 36,000 commits of one repository. So the
  search looks first at the files the checkout has, which takes about a second, and tells of those
  while the whole one goes on. One that took long is not made again in full as the history moves.
- **No polling.** A status that says something moved asks for the next read. The other working trees
  are looked at again when the window comes back, since nothing here watches them.
- **Only while Git can answer.** Reads begin with a session's first status of the repository and rest
  at a gap in its statuses: a file service that just started, as after its machine was connected,
  knows no repository before it has looked for them, and answers that there is none. What is wanted
  meanwhile waits and then arrives by itself. While the machine is not connected the graph keeps what
  it had, says so above it and offers what connects the machine.

## Drawing it

- A line is a branch as people think of it: a chain along first parents. The main branch keeps the
  first column and the branch checked out stands next to it, so both stay in place while others come
  and go beside them.
- A branch keeps its color while others come and go. The branch checked out, the main one and what
  only the remote's version of the current one has are colored apart.
- Every branch and tag of a commit stands before its message with its whole name, a branch and the
  same one of a remote as one label. Names that do not fit beside the message take further lines, by
  which the row grows, because a count in their place says that there are more but not which. Only
  dozens of names, as a release of many packages puts on one commit, are cut to a few lines and a
  count that shows the rest in place. How many lines a row takes never depends on its message, which
  is read only near the rows in sight, so the scroll bar still tells the truth.
- What does not fit in the room for lines ends in an arrow, which leads to the line's other end: a
  message that starts in another place on every row cannot be read, and a graph wider than its text
  has no use.
- Lines are drawn in blocks of rows as SVG, and only the rows near those in sight are in the page.
- The look is the one every history and every list of the product has: lanes, commit dots and labels
  follow [History lanes, commit dots and labels](file-bar.md#history-lanes-commit-dots-and-labels),
  and rows, the columns' names and the branches beside the table follow
  [List rows, section headings, and labels](../../../docs/frontend/visual-foundations.md#list-rows-section-headings-and-labels).
  Two marks are this view's own: a stash is an open square and uncommitted changes an open ring,
  neither filled, as nothing of them is in the history.
- The table scrolls with a scroll bar whose room is always kept, so a row's tile ends where that room
  starts, and no column moves as the bar comes and goes.

## Working on the repository

`operations/` holds everything that changes a repository, beside the view and unknown to it.

- **For someone who knows no Git command.** A dialog says in one sentence what will happen to their
  branch, computed from the graph and never guessed: how many commits come, which are lost, whether it
  will conflict, who has them already. The command it runs stands below, for those who do know it.
- **A row says what it does and no more.** Its menu stands on what it is done to, and the dialog of an
  act that asks names both sides, so no row repeats the branch checked out or the commit pressed.
  Only merge, rebase and reset say which way they go.
- **A row is named by Git's verb where people meet that verb elsewhere.** Checkout, cherry-pick,
  revert, rebase, reset and upstream are the words of an Agent's output, of Git's own messages and of
  Source Control, so the row, the dialog's title and its button take them, and the dialog's sentence
  says what the word means to someone who does not know it. A plain name stays where it is the one
  people meet, as Undo Last Commit is Source Control's. A row after a drop that moves a branch says
  Move, which is what the hand just did.
- **Only what loses work or needs an answer asks.** Everything else runs at once, and what it moved or
  removed comes back with Undo.
- **Nothing runs on what is no longer so.** A change names where the branch stood when the person
  agreed, and stops when it stands elsewhere.
- **A drag never changes anything.** Dropping a branch or a commit opens the menu of what the two can
  do together, with both names in every row, because a slip of the hand must not rewrite a branch.
- **`git pull` is never run**, since what it does hangs on `pull.rebase` and `pull.ff` in the person's
  configuration. A pull fetches, looks at both sides, and asks only where both have commits.
- **What cannot be done is shown with its reason**, not hidden; only what makes no sense is left out.

No picture of an author is shown: every service for them would learn whose commits someone reads.
Branches stacked on one that is rewritten keep their old commits, as the dialog says, because
`git.rewrite` has no field for `--update-refs`.

## Changing it

- **An operation:** add its write to the [contract](../../../schemas/files/README.md) and to
  `GitGraphMutation`, its act under `operations/`, and its row to `graphMenu.ts`, which every menu, the
  details and a drop share. Its dialog states a plan (`operations/types/`), and needs no component.
- **An option of the view:** add it to `GraphViewOptions` with its default. The strict stored shape in
  `graph-view-storage.ts` then drops what older windows stored, and with it only the arrangement.
- **A way to open it:** run `git-graph.graph.open` with a repository, a commit in it, or a path, whose
  history then shows alone; with the files a door stands for, as a Workspace's row gives the
  Workspace's own; or with the Area of a row of Tabs, as that row's New Tab menu gives its own, which
  stands for the files the File Bar shows and has the graph stand as a new Tab at the row's end. A
  door asks which of several repositories is meant only when it cannot know: it takes the one around
  the file open in front, where it stands for nothing but the files the File Bar shows, then the one
  that holds the folder its files start at, whatever lies below that, then the one the Workspace
  showed last, which the device keeps by Session, Workspace and machine
  (`orchbee:git-graph:opened-repositories:v1`).
- **What a row or a line looks like:** where rows stand and how high they are is in
  `graph/graph-row-places.ts`, how labels fill them in `utils/label-lines.ts`, the sizes of the
  lines in `graph/graph-drawing.ts`, and their colors in the design tokens `--ob-comp-git-graph-*`.

## Terminal interface

The TUI has no graph. It comes with the [TUI's File Bar](file-bar.md#terminal-interface), whose
owner it shares, and is complete once it shows the same history and offers the same Actions over the
same `files-graph` operations.
