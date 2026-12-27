export const enUSGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Abort Merge} rebase {Abort Rebase} pick {Abort Cherry-Pick} other {Abort Revert}}',
	'gitGraphOperations.abort.summary':
		'Everything goes back to how it was before it started. Conflicts you already resolved are lost.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Abort the merge} rebase {Abort the rebase} pick {Abort the cherry-pick} other {Abort the revert}}',
	'gitGraphOperations.activity':
		'{act, select, delete {Deleting branches…} fetch {Fetching…} merge {Merging…} pick {Cherry-picking…} pull {Pulling…} push {Pushing…} rebase {Rebasing…} revert {Reverting…} rewrite {Rewriting commits…} stash {Stashing…} switch {Switching…} other {Working…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Putting your uncommitted changes back led to conflicts. Decide what stays; they are also in a stash, so nothing is lost.',
	'gitGraphOperations.autostash.hint': 'They are put back right after.',
	'gitGraphOperations.autostash.label': 'Set my uncommitted changes aside meanwhile',
	'gitGraphOperations.autostash.note':
		'Your uncommitted changes are set aside meanwhile and put back right after.',
	'gitGraphOperations.banner.abort': 'Abort…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {# file needs} other {# files need}} you to decide what stays.',
	'gitGraphOperations.banner.continue': 'Continue',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Conflicts in {files} are not resolved yet.} =2 {Conflicts in {files} are not resolved yet.} other {Conflicts in # files are not resolved yet, {files} among them.}}',
	'gitGraphOperations.banner.open': 'Open Conflicts',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {A merge is in progress} rebase {A rebase is in progress} pick {A cherry-pick is in progress} other {A revert is in progress}}',
	'gitGraphOperations.banner.ready': 'Nothing is left to decide. Continue to finish it.',
	'gitGraphOperations.banner.rewriting': 'Rewriting commits of {branch}',
	'gitGraphOperations.banner.skip': 'Skip This Commit',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {Merging {name} into {branch}} rebase {Rebasing {branch} onto {name}} pick {Cherry-picking {name} onto {branch}} other {Reverting {name}}}',
	'gitGraphOperations.blocked.along': 'Take them along',
	'gitGraphOperations.blocked.alongDetail':
		'They are set aside and put back after the switch. Where the two sides differ, you may have to decide.',
	'gitGraphOperations.blocked.leave': 'Leave them in a stash',
	'gitGraphOperations.blocked.leaveDetail': 'They wait in the graph until you apply them.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Switching to {name} would overwrite some of them.} one {Switching to {name} would overwrite your changes in this file:} other {Switching to {name} would overwrite your changes in these # files:}}',
	'gitGraphOperations.blocked.title': 'Your uncommitted changes are in the way',
	'gitGraphOperations.branch.carries': 'Your uncommitted changes come along.',
	'gitGraphOperations.branch.submit': 'Create Branch',
	'gitGraphOperations.branch.switch': 'Switch to it',
	'gitGraphOperations.branch.title': 'Create a branch from {name}',
	'gitGraphOperations.category': 'Git Graph',
	'gitGraphOperations.clean.all': 'All {count} branches',
	'gitGraphOperations.clean.content': 'Its changes are in {name}',
	'gitGraphOperations.clean.done':
		'{count, plural, one {Deleted {name}.} other {Deleted # branches.}}',
	'gitGraphOperations.clean.fetch': 'Fetch First',
	'gitGraphOperations.clean.gone':
		'Its remote branch is gone, {count, plural, one {# commit is} other {# commits are}} only here',
	'gitGraphOperations.clean.held': 'Other branches have all of it',
	'gitGraphOperations.clean.kept': 'Not in {main}, but all of it is in {name}',
	'gitGraphOperations.clean.list': 'Branches to delete',
	'gitGraphOperations.clean.lost':
		'Loses {count, plural, one {{name}} other {# commits, the latest {name}}}',
	'gitGraphOperations.clean.merged': 'All of it is in {name}',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# commit is} other {# commits are}} only here',
	'gitGraphOperations.clean.reading': 'Comparing with {name}…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Delete Branches} one {Delete # Branch} other {Delete # Branches}}',
	'gitGraphOperations.clean.submitLost':
		'Delete {count, plural, one {# Branch} other {# Branches}} and {lost, plural, one {# Commit} other {# Commits}}',
	'gitGraphOperations.clean.summary': 'Merged branches are checked for you.',
	'gitGraphOperations.clean.title': 'Clean Up Branches',
	'gitGraphOperations.combine.done': 'Combined {count} commits into one.',
	'gitGraphOperations.combine.message': 'Message of the new commit',
	'gitGraphOperations.combine.submit': 'Combine',
	'gitGraphOperations.combine.title': 'Combine {count} commits into one',
	'gitGraphOperations.commit.name': '“{subject}”',
	'gitGraphOperations.commit.several': '{count, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.commit.stagedHint': 'The changes wait in Source Control for you to commit.',
	'gitGraphOperations.commit.straightAway': 'Commit right away',
	'gitGraphOperations.delete.content':
		'Its changes are already in {main}, as after a squash merge, so nothing of what it did is lost.',
	'gitGraphOperations.delete.done': 'Deleted {name}.',
	'gitGraphOperations.delete.held': 'Other branches have all of its commits.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {This commit is in no other branch and would be lost:} other {These # commits are in no other branch and would be lost:}}',
	'gitGraphOperations.delete.merged': 'All of its commits are in {other}.',
	'gitGraphOperations.delete.remote': 'Also delete {upstream}',
	'gitGraphOperations.delete.remoteHint': 'Everyone else who uses it loses it too.',
	'gitGraphOperations.delete.submit': 'Delete Branch',
	'gitGraphOperations.delete.title': 'Delete {name}',
	'gitGraphOperations.dialog.cancel': 'Cancel',
	'gitGraphOperations.dialog.changed':
		'You are on {branch} now, so this no longer applies. Close it and start again.',
	'gitGraphOperations.dialog.changedDetached':
		'You are on no branch now, so this no longer applies. Close it and start again.',
	'gitGraphOperations.dialog.close': 'Close',
	'gitGraphOperations.dialog.command': 'Git command',
	'gitGraphOperations.dialog.commits': 'Commits',
	'gitGraphOperations.dialog.copied': 'Copied',
	'gitGraphOperations.dialog.copyCommand': 'Copy command',
	'gitGraphOperations.dialog.gone':
		'What this is about is gone. Close it and look at the graph again.',
	'gitGraphOperations.dialog.how': 'How',
	'gitGraphOperations.dialog.label': '{label} (optional)',
	'gitGraphOperations.dialog.message': 'Message',
	'gitGraphOperations.dialog.more': '{count, plural, one {and # more} other {and # more}}',
	'gitGraphOperations.dialog.name': 'Name',
	'gitGraphOperations.dialog.reading': 'Reading…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# file goes back to how it was at the last commit} other {# files go back to how they were at the last commit}}{news, plural, one {, and # new file is deleted:} other {, and # new files are deleted:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# file goes back to how it was at the last commit:} other {# files go back to how they were at the last commit:}}',
	'gitGraphOperations.discard.done': 'Discarded your changes.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {# new file is deleted:} other {# new files are deleted:}}',
	'gitGraphOperations.discard.onlyNew':
		'There are only new files. They stay unless you delete them too.',
	'gitGraphOperations.discard.submit': 'Discard Changes',
	'gitGraphOperations.discard.title': 'Discard all uncommitted changes',
	'gitGraphOperations.discard.unread':
		'Every changed file goes back to how it was at the last commit.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Also delete # new file} other {Also delete # new files}}',
	'gitGraphOperations.drop.back': 'Move {name} Back to {onto}…',
	'gitGraphOperations.drop.compare': 'Compare {name} with {onto}',
	'gitGraphOperations.drop.forward': 'Move {name} Forward to {onto}',
	'gitGraphOperations.drop.merge': 'Merge {name} into {onto}…',
	'gitGraphOperations.drop.move': 'Move {name} to {onto}…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {Cherry-Pick {name} onto {onto}…} other {Cherry-Pick # Commits onto {onto}…}}',
	'gitGraphOperations.drop.pull': 'Pull {name} into {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': 'Push {name} to {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': 'Rebase {name} onto {onto}…',
	'gitGraphOperations.drop.update': 'Update {onto} from {name}',
	'gitGraphOperations.edit.action': 'What happens to {name}',
	'gitGraphOperations.edit.done':
		'{count, plural, one {Edited # commit} other {Edited # commits}} of {branch}.',
	'gitGraphOperations.edit.drop': 'Remove',
	'gitGraphOperations.edit.fixup': 'Combine, without its message',
	'gitGraphOperations.edit.keep': 'Keep',
	'gitGraphOperations.edit.move': 'Move {name}, or drag it',
	'gitGraphOperations.edit.noneBelow': 'Below it is nothing to combine it with.',
	'gitGraphOperations.edit.noneLeft': 'At least one commit has to stay.',
	'gitGraphOperations.edit.reword': 'Change message',
	'gitGraphOperations.edit.squash': 'Combine with the one below',
	'gitGraphOperations.edit.submit': 'Apply',
	'gitGraphOperations.edit.summary': 'The newest is on top. Drag commits to change their order.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Edit the last commit} other {Edit the last # commits}} of {branch}',
	'gitGraphOperations.failure.behind': '{upstream} has commits you do not have yet.',
	'gitGraphOperations.failure.copy': 'Couldn’t copy.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {Your uncommitted changes are in the way.} one {Your uncommitted changes in {files} are in the way.} =2 {Your uncommitted changes in {files} are in the way.} other {Your uncommitted changes in # files are in the way, {files} among them.}}',
	'gitGraphOperations.failure.long':
		'That is too much for one go. Shorten the text or choose fewer commits, then try again.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} already has these changes, so nothing was added.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} no longer has these changes, so there was nothing to revert.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {The remote branch that {branch} followed is gone.} other {{branch} does not follow a remote branch yet.}}',
	'gitGraphOperations.failure.operation':
		'A merge or rebase is still in progress. Finish or abort it first.',
	'gitGraphOperations.failure.own':
		'{branch} has commits of its own, so it can’t just move forward. Switch to it and pull instead.',
	'gitGraphOperations.failure.remoteMoved':
		'The remote has changed since you last fetched, so nothing was pushed.',
	'gitGraphOperations.failure.stale':
		'Something else moved in the repository meanwhile, so nothing was changed. Look at the graph, then try again.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {It is still in {name}.} other {They are still in {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {It is in no other branch. You can get it back with Undo, and later from “Earlier Positions of {branch}”.} other {They are in no other branch. You can get them back with Undo, and later from “Earlier Positions of {branch}”.}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {It is still in another branch.} other {They are still in other branches.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} is in no other branch. You can get it back with Undo, and later from “Earlier Positions of {branch}”.} other {# of them are in no other branch. You can get them back with Undo, and later from “Earlier Positions of {branch}”.}}',
	'gitGraphOperations.look.branch': 'Work on from here',
	'gitGraphOperations.look.branchDetail': 'Creates a branch at this commit and switches to it.',
	'gitGraphOperations.look.branchSubmit': 'Create and Switch',
	'gitGraphOperations.look.only': 'Just look around',
	'gitGraphOperations.look.onlyDetail':
		'Your files become what they were at this commit. Commits you make here belong to no branch and are easy to lose.',
	'gitGraphOperations.look.submit': 'Switch',
	'gitGraphOperations.look.title': 'Switch to {name}',
	'gitGraphOperations.menu.branchFrom': 'Create Branch from {name}…',
	'gitGraphOperations.menu.branchHere': 'Create Branch Here…',
	'gitGraphOperations.menu.change': 'Edit This Commit',
	'gitGraphOperations.menu.clean': 'Clean Up Branches…',
	'gitGraphOperations.menu.combine': 'Combine with the Commit Below…',
	'gitGraphOperations.menu.combineMany': 'Combine {count} Commits into One…',
	'gitGraphOperations.menu.commit': 'Commit in Source Control',
	'gitGraphOperations.menu.compareFiles': 'Compare with Your Files',
	'gitGraphOperations.menu.compareTwo': 'Compare These Two',
	'gitGraphOperations.menu.compareWith': 'Compare with {branch}',
	'gitGraphOperations.menu.copyHash': '{count, plural, one {Copy Hash} other {Copy # Hashes}}',
	'gitGraphOperations.menu.copyLink': 'Copy Link',
	'gitGraphOperations.menu.copyMessage': 'Copy Message',
	'gitGraphOperations.menu.copyName': 'Copy Name',
	'gitGraphOperations.menu.copyPath': 'Copy Path',
	'gitGraphOperations.menu.delete': 'Delete…',
	'gitGraphOperations.menu.deleteRemote': 'Delete on {remote}…',
	'gitGraphOperations.menu.deleteStash': 'Delete Stash',
	'gitGraphOperations.menu.discard': 'Discard All Changes…',
	'gitGraphOperations.menu.edit': 'Edit Commits down to Here…',
	'gitGraphOperations.menu.fetch': 'Fetch',
	'gitGraphOperations.menu.look': 'Switch to This Commit…',
	'gitGraphOperations.menu.lookAt': 'Switch to {name}…',
	'gitGraphOperations.menu.merge': 'Merge into {branch}…',
	'gitGraphOperations.menu.more': 'More',
	'gitGraphOperations.menu.moveOther': 'Move Another Branch Here…',
	'gitGraphOperations.menu.pick': 'Cherry-Pick onto {branch}…',
	'gitGraphOperations.menu.pickCurrent': 'Cherry-Pick onto the Current Branch',
	'gitGraphOperations.menu.pickMany': 'Cherry-Pick {count} Commits onto {branch}…',
	'gitGraphOperations.menu.positions': 'Earlier Positions of {branch}…',
	'gitGraphOperations.menu.prune': 'Forget Deleted Remote Branches',
	'gitGraphOperations.menu.publish': 'Publish…',
	'gitGraphOperations.menu.pull': 'Pull',
	'gitGraphOperations.menu.pullInto': 'Pull into {branch}',
	'gitGraphOperations.menu.push': 'Push',
	'gitGraphOperations.menu.pushTag': 'Push to {remote}',
	'gitGraphOperations.menu.pushTagTo': 'Push to',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Push up to Here} one {Push # Commit up to Here} other {Push # Commits up to Here}}',
	'gitGraphOperations.menu.rebase': 'Rebase {branch} onto This…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Remove from {branch}…} other {Remove # Commits from {branch}…}}',
	'gitGraphOperations.menu.rename': 'Rename…',
	'gitGraphOperations.menu.reset': 'Reset {branch} to Here…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Revert This Commit…} other {Revert # Commits…}}',
	'gitGraphOperations.menu.reword': 'Change Its Message…',
	'gitGraphOperations.menu.showWorkspace': 'Go to {workspace}',
	'gitGraphOperations.menu.stash': 'Stash Changes…',
	'gitGraphOperations.menu.stashApply': 'Apply and Keep the Stash',
	'gitGraphOperations.menu.stashBranch': 'Create Branch from the Stash…',
	'gitGraphOperations.menu.stashPop': 'Apply and Delete the Stash',
	'gitGraphOperations.menu.switch': 'Switch to {name}',
	'gitGraphOperations.menu.tagDetails': 'Show Tag Details',
	'gitGraphOperations.menu.tagHere': 'Create Tag Here…',
	'gitGraphOperations.menu.takeBack': 'Undo Last Commit…',
	'gitGraphOperations.menu.update': 'Update from {upstream}',
	'gitGraphOperations.menu.updateLocal': 'Update {local} from {name}',
	'gitGraphOperations.menu.upstream': 'Set Upstream…',
	'gitGraphOperations.menu.web': 'Open on {site}',
	'gitGraphOperations.merge.always': 'Always create a merge commit',
	'gitGraphOperations.merge.alwaysHint':
		'The history then shows that these commits came from a branch of their own.',
	'gitGraphOperations.merge.done': 'Merged {name} into {branch}.',
	'gitGraphOperations.merge.forward':
		'{branch} has no commits of its own since then, so it just moves forward to {name} (fast-forward).',
	'gitGraphOperations.merge.message': 'Message of the new commit',
	'gitGraphOperations.merge.submit': 'Merge',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Brings # commit into {branch}.} other {Brings # commits into {branch}.}}',
	'gitGraphOperations.merge.title': 'Merge {name} into {branch}',
	'gitGraphOperations.merge.wayMerge': 'Merge',
	'gitGraphOperations.merge.wayMergeDetail':
		'Keeps every commit, and joins the two lines in the history.',
	'gitGraphOperations.merge.waySquash': 'As one single commit',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} gets all the changes in one new commit. Git will not know that {name} was merged.',
	'gitGraphOperations.merge.wayStage': 'Merge, but leave the commit to me',
	'gitGraphOperations.merge.wayStageDetail':
		'The changes wait in Source Control for you to check and commit.',
	'gitGraphOperations.message.empty': 'Enter a message.',
	'gitGraphOperations.message.long': 'This message is too long.',
	'gitGraphOperations.message.longTogether': 'Together, these messages are too long.',
	'gitGraphOperations.move.branch': 'Branch',
	'gitGraphOperations.move.done': '{branch} is at {name} now.',
	'gitGraphOperations.move.submit': 'Move Branch',
	'gitGraphOperations.move.title': 'Move a branch to {name}',
	'gitGraphOperations.name.becomes': 'It will be named {name}.',
	'gitGraphOperations.name.beside': '{other} exists, and Git cannot keep both names.',
	'gitGraphOperations.name.empty': 'Enter a name.',
	'gitGraphOperations.name.exists': '{name} already exists.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {Cherry-picked {name} onto {branch}.} other {Cherry-picked # commits onto {branch}.}}',
	'gitGraphOperations.pick.origin': 'Note the original commit in the message',
	'gitGraphOperations.pick.pause':
		'If one of them conflicts, copying stops there and waits for you to decide.',
	'gitGraphOperations.pick.side': 'This commit is a merge. Which changes should be copied?',
	'gitGraphOperations.pick.submit':
		'{count, plural, one {Cherry-Pick} other {Cherry-Pick # Commits}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} gets a new commit with the same changes. The original stays where it is.} other {{branch} gets # new commits with the same changes, the oldest first. The originals stay where they are.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {Cherry-pick {name} onto {branch}} other {Cherry-pick # commits onto {branch}}}',
	'gitGraphOperations.position.amend': 'Changed the last commit',
	'gitGraphOperations.position.commit': 'Committed',
	'gitGraphOperations.position.create': 'Created the branch',
	'gitGraphOperations.position.fetch': 'Updated from the remote branch',
	'gitGraphOperations.position.merge': 'Merged {name}',
	'gitGraphOperations.position.now': 'Now',
	'gitGraphOperations.position.pick': 'Cherry-picked a commit',
	'gitGraphOperations.position.pull': 'Pulled',
	'gitGraphOperations.position.rebase': 'Rebased',
	'gitGraphOperations.position.rename': 'Renamed the branch',
	'gitGraphOperations.position.reset': 'Reset the branch',
	'gitGraphOperations.position.revert': 'Reverted a commit',
	'gitGraphOperations.positions.back': 'Move {branch} Back',
	'gitGraphOperations.positions.branchName': 'Name of the new branch',
	'gitGraphOperations.positions.empty': 'Git kept no record of where {branch} was.',
	'gitGraphOperations.positions.field': 'Positions, the latest first',
	'gitGraphOperations.positions.gone': 'Git has removed this commit meanwhile.',
	'gitGraphOperations.positions.submit': 'Create Branch There',
	'gitGraphOperations.positions.summary':
		'Everywhere {branch} was, also what a reset or a rebase took away. Choose what you want back.',
	'gitGraphOperations.positions.title': 'Earlier positions of {branch}',
	'gitGraphOperations.preview.busy': 'Checking for conflicts…',
	'gitGraphOperations.preview.clean': 'No conflicts.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# file conflicts. Once it has started, you decide what stays:} other {# files conflict. Once it has started, you decide what stays:}}',
	'gitGraphOperations.preview.failed': 'Couldn’t check for conflicts.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# file will probably conflict:} other {# files will probably conflict:}}',
	'gitGraphOperations.preview.probablyClean': 'Conflicts are unlikely.',
	'gitGraphOperations.preview.unsupported':
		'The Git on this machine is too old to check for conflicts beforehand.',
	'gitGraphOperations.publish.adds': '{name} exists already. Your commits are added to it.',
	'gitGraphOperations.publish.name': 'Name on {remote}',
	'gitGraphOperations.publish.other': '{name} exists already and has other commits.',
	'gitGraphOperations.publish.remote': 'Remote',
	'gitGraphOperations.publish.submit': 'Publish',
	'gitGraphOperations.publish.summary':
		'Creates the branch on the remote. {branch} follows it from then on.',
	'gitGraphOperations.publish.title': 'Publish {branch}',
	'gitGraphOperations.pull.brought': 'From {upstream}',
	'gitGraphOperations.pull.done': 'Pulled {upstream} into {branch}.',
	'gitGraphOperations.pull.mergeDetail':
		'Keeps every commit as it is, and joins the two lines with a merge commit.',
	'gitGraphOperations.pull.rebase': 'Put my commits on top',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} has only merges of its own, so it just moves forward to {upstream}.} one {Your commit is made again after those from {upstream}, so the history stays one line.} other {Your # commits are made again after those from {upstream}, so the history stays one line.}}',
	'gitGraphOperations.pull.submit': 'Pull',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# commit comes} other {# commits come}} from {upstream}, and {own, plural, one {# is} other {# are}} only here.',
	'gitGraphOperations.pull.title': 'Pull {upstream} into {branch}',
	'gitGraphOperations.push.force': 'Force Push',
	'gitGraphOperations.push.forced': '{upstream} is the same as {branch} now.',
	'gitGraphOperations.push.nothing': 'Everything is on {upstream} already.',
	'gitGraphOperations.push.pull': 'Pull',
	'gitGraphOperations.push.pullAnyway': 'Pull Anyway',
	'gitGraphOperations.push.pullFirst': 'Pull First',
	'gitGraphOperations.push.rewrittenSummary':
		'You changed commits after they were pushed. A pull brings the old ones back beside the new; a force push replaces them, which others who use {upstream} will notice.',
	'gitGraphOperations.push.rewrittenTitle': '{upstream} still has the old version of your commits',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Pull first to keep it. A force push throws it away for everyone who uses {upstream}.} other {Pull first to keep them. A force push throws them away for everyone who uses {upstream}.}}',
	'gitGraphOperations.push.switchFirst': 'Switch to {branch}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Switch to {branch} and pull to keep it. A force push throws it away for everyone who uses {upstream}.} other {Switch to {branch} and pull to keep them. A force push throws them away for everyone who uses {upstream}.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} has a commit that {branch} does not have} other {{upstream} has # commits that {branch} does not have}}',
	'gitGraphOperations.rebase.done': 'Rebased {branch} onto {name}.',
	'gitGraphOperations.rebase.forward':
		'{branch} has no commits of its own, so it just moves forward to {name}.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {# merge commit disappears. What it brought in stays, as ordinary commits.} other {# merge commits disappear. What they brought in stays, as ordinary commits.}}',
	'gitGraphOperations.rebase.submit': 'Rebase',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {The commit that only {branch} has is made again after {name}, so the history stays one line.} other {The # commits that only {branch} has are made again after {name}, so the history stays one line.}}',
	'gitGraphOperations.rebase.title': 'Rebase {branch} onto {name}',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'Not next to each other',
	'gitGraphOperations.refused.away': 'Not connected',
	'gitGraphOperations.refused.busy': 'Git is busy',
	'gitGraphOperations.refused.changes': 'No uncommitted changes',
	'gitGraphOperations.refused.closed': 'Repository not open',
	'gitGraphOperations.refused.current': 'Switch away first',
	'gitGraphOperations.refused.detached': 'Not on a branch',
	'gitGraphOperations.refused.elsewhere': 'Not in {branch}',
	'gitGraphOperations.refused.first': 'The first commit',
	'gitGraphOperations.refused.has': 'Already in {branch}',
	'gitGraphOperations.refused.long': 'Too many commits',
	'gitGraphOperations.refused.main': 'The main branch',
	'gitGraphOperations.refused.merge': 'A merge in between',
	'gitGraphOperations.refused.mergeItself': 'A merge commit',
	'gitGraphOperations.refused.noBranch': 'No other branch',
	'gitGraphOperations.refused.noRemote': 'No remote',
	'gitGraphOperations.refused.nothing': 'Nothing to clean up',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Finish the merge first} rebase {Finish the rebase first} pick {Finish the cherry-pick first} other {Finish the revert first}}',
	'gitGraphOperations.refused.own': 'Has its own commits',
	'gitGraphOperations.refused.pullFirst': 'Pull first',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Switch to {branch} first',
	'gitGraphOperations.refused.unpushed': 'Not pushed yet',
	'gitGraphOperations.refused.unread': 'Not read that far',
	'gitGraphOperations.refused.upToDate': 'Up to date',
	'gitGraphOperations.refused.worktree': 'Open in {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {Removed {name} from {branch}.} other {Removed # commits from {branch}.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Remove Commit} other {Remove # Commits}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {What it changed disappears from your files too.} other {What they changed disappears from your files too.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {Remove {name} from {branch}} other {Remove # commits from {branch}}}',
	'gitGraphOperations.rename.keeps': '{upstream} keeps its name.',
	'gitGraphOperations.rename.submit': 'Rename',
	'gitGraphOperations.rename.title': 'Rename {branch}',
	'gitGraphOperations.reset.back': 'Move {branch} back to {name}',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} gets # commit it did not have.} other {{branch} gets # commits it did not have.}}',
	'gitGraphOperations.reset.done': 'Reset {branch} to {name}.',
	'gitGraphOperations.reset.files': 'What happens to your files',
	'gitGraphOperations.reset.hard': 'Discard all changes',
	'gitGraphOperations.reset.hardDetail':
		'Your files become what they are at {name}. Uncommitted changes are gone for good.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# file has uncommitted changes that nothing brings back:} other {# files have uncommitted changes that nothing brings back:}}',
	'gitGraphOperations.reset.keep': 'Update the files too',
	'gitGraphOperations.reset.keepDetail': 'They become what they are at {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'They become what they are at {name}. Changes you have not committed stay.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {This commit leaves {branch}:} other {These # commits leave {branch}:}}',
	'gitGraphOperations.reset.mixed': 'Keep all changes',
	'gitGraphOperations.reset.mixedDetail':
		'Your files stay exactly as they are. What is different then shows as uncommitted changes.',
	'gitGraphOperations.reset.soft': 'Keep all changes, ready to commit',
	'gitGraphOperations.reset.softDetail':
		'The same, but already staged, so that you can commit it anew at once.',
	'gitGraphOperations.reset.submit': 'Reset',
	'gitGraphOperations.reset.submitHard': 'Reset and Discard',
	'gitGraphOperations.reset.takeBack': 'Undo the last commit, {name}',
	'gitGraphOperations.reset.takeBackDone': 'Undid the last commit, {name}.',
	'gitGraphOperations.reset.takeBackSubmit': 'Undo Last Commit',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Undo and Discard',
	'gitGraphOperations.reset.title': 'Reset {branch} to {name}',
	'gitGraphOperations.reset.to': 'Move {branch} to {name}',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Reverted {name}.} other {Reverted # commits.}}',
	'gitGraphOperations.revert.pause':
		'If one of them conflicts, it stops there and waits for you to decide.',
	'gitGraphOperations.revert.side': 'This commit is a merge. Which changes should be undone?',
	'gitGraphOperations.revert.submit': 'Revert',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Adds a commit that takes them back. The commit itself stays in the history, so this is safe even after others got it.} other {Adds # commits that take them back, the newest first. The commits themselves stay in the history, so this is safe even after others got them.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Revert {name}} other {Revert # commits}}',
	'gitGraphOperations.reword.done': 'Changed the message.',
	'gitGraphOperations.reword.submit': 'Change Message',
	'gitGraphOperations.reword.title': 'Change the message of {name}',
	'gitGraphOperations.save.hint': 'Text that is not saved stays out of the stash.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Save {name} first} other {Save # open files first}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {This commit is already on {remote}.} all {These commits are already on {remote}.} other {{count, plural, one {# of these commits is} other {# of these commits are}} already on {remote}.}} Changing {kind, select, one {it} other {them}} makes a second version, beside the one others may have.',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} has} other {{names} have}} {kind, select, one {this commit} all {these commits} other {some of these commits}} too and {branches, plural, one {keeps} other {keep}} the old {kind, select, one {version} other {versions}}, so both will show.',
	'gitGraphOperations.shared.others':
		'{count, plural, one {# other branch} other {# other branches}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {This commit is already on {remote}.} all {These commits are already on {remote}.} other {{count, plural, one {# of these commits is} other {# of these commits are}} already on {remote}.}} {branch} will need a force push, which others who use it will notice.',
	'gitGraphOperations.side.detail': 'Compared with {name}',
	'gitGraphOperations.side.label': 'What {other} brought into {name}',
	'gitGraphOperations.stash.done': 'Deleted the stash {name}.',
	'gitGraphOperations.stash.submit': 'Stash',
	'gitGraphOperations.stash.summary':
		'Your files go back to the last commit. The changes wait in a stash, which shows in the graph, until you apply it.',
	'gitGraphOperations.stash.title': 'Stash your changes',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {Include # new file} other {Include # new files}}',
	'gitGraphOperations.stashBranch.summary':
		'It starts at the commit the stash was made on, with the stashed changes in your files. The stash is deleted.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} is # commit behind {upstream}.} other {{branch} is # commits behind {upstream}.}}',
	'gitGraphOperations.switch.other':
		'You already have another branch named {name}, so this one needs a different name.',
	'gitGraphOperations.switch.update': 'Update',
	'gitGraphOperations.tag.messageHint': 'With a message, the tag also says who made it and when.',
	'gitGraphOperations.tag.push': 'Also push it to {remote}',
	'gitGraphOperations.tag.pushed': 'Pushed {name} to {remote}.',
	'gitGraphOperations.tag.submit': 'Create Tag',
	'gitGraphOperations.tag.taken': '{remote} has another tag named {name}.',
	'gitGraphOperations.tag.title': 'Create a tag at {name}',
	'gitGraphOperations.tagDelete.done': 'Deleted the tag {name}.',
	'gitGraphOperations.tagDelete.remote': 'Also delete it on {remote}',
	'gitGraphOperations.tagDelete.submit': 'Delete Tag',
	'gitGraphOperations.tagDelete.title': 'Delete the tag {name}',
	'gitGraphOperations.undo.asideSummary':
		'{branch} goes back to where it was, and your uncommitted changes come back as they were. What you have done to your files since then is lost.',
	'gitGraphOperations.undo.asideTitle': 'Go back to before this change',
	'gitGraphOperations.undo.moved':
		'{branch} has moved on since, so this can’t be undone here any more. Its earlier positions are still there.',
	'gitGraphOperations.undo.movedDetached':
		'You have moved on since, so this can’t be undone here any more.',
	'gitGraphOperations.undo.positions': 'Earlier Positions…',
	'gitGraphOperations.undo.submit': 'Undo',
	'gitGraphOperations.upstream.field': 'Remote branch',
	'gitGraphOperations.upstream.none': 'None',
	'gitGraphOperations.upstream.submit': 'Set Upstream',
	'gitGraphOperations.upstream.summary': 'Pull and push use this branch.',
	'gitGraphOperations.upstream.title': 'Set the upstream of {branch}',
	'gitGraphOperations.web.title': 'Open on the Web',
	'gitGraphOperations.word.checkout': 'checkout',
	'gitGraphOperations.word.detached': 'detached HEAD',
	'gitGraphOperations.word.drop': 'drop',
	'gitGraphOperations.word.forward': 'fast-forward',
	'gitGraphOperations.word.interactive': 'interactive rebase',
	'gitGraphOperations.word.merge': 'merge',
	'gitGraphOperations.word.pick': 'cherry-pick',
	'gitGraphOperations.word.pop': 'pop',
	'gitGraphOperations.word.prune': 'prune',
	'gitGraphOperations.word.rebase': 'rebase',
	'gitGraphOperations.word.reflog': 'reflog',
	'gitGraphOperations.word.reset': 'reset',
	'gitGraphOperations.word.revert': 'revert',
	'gitGraphOperations.word.squash': 'squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'upstream',
} as const;

export type GitGraphOperationsMessageId = keyof typeof enUSGitGraphOperationsMessages;
