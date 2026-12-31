export const enUSProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Clear terminal',
	'terminal.projected.action.copy': 'Copy',
	'terminal.projected.action.findNext': 'Find next match',
	'terminal.projected.action.findOpen': 'Find in terminal',
	'terminal.projected.action.findPrevious': 'Find previous match',
	'terminal.projected.action.hintsOpen': 'Quick Select',
	'terminal.projected.action.insertPaths': 'Insert paths',
	'terminal.projected.action.insertText': 'Insert text',
	'terminal.projected.action.openLink': 'Open link or file',
	'terminal.projected.action.paste': 'Paste',
	'terminal.projected.action.promptNext': 'Scroll to next shell prompt',
	'terminal.projected.action.promptPrevious': 'Scroll to previous shell prompt',
	'terminal.projected.action.reset': 'Reset terminal',
	'terminal.projected.action.scrollLineDown': 'Scroll down one line',
	'terminal.projected.action.scrollLineUp': 'Scroll up one line',
	'terminal.projected.action.scrollPageDown': 'Scroll down one page',
	'terminal.projected.action.scrollPageUp': 'Scroll up one page',
	'terminal.projected.action.scrollToBottom': 'Scroll to bottom',
	'terminal.projected.action.scrollToTop': 'Scroll to top',
	'terminal.projected.action.selectAll': 'Select all',
	'terminal.projected.action.takeControl': 'Type here',
	'terminal.projected.action.quotaResumeAsk': 'Resume after this quota reset',
	'terminal.projected.action.quotaResumeCallOff': "Don't resume after this quota reset",
	'terminal.projected.unavailable.disconnected': 'Terminal disconnected',
	'terminal.projected.unavailable.noSelection': 'Select text first',
	'terminal.projected.accessibility.deleted': 'Deleted: {text}',
	'terminal.projected.accessibility.row': 'Terminal row {row}: {text}',
	'terminal.projected.accessibility.screenCursor':
		'Terminal screen, cursor at row {row}, column {column}',
	'terminal.projected.accessibility.selection': 'Selected text: {text}',
	'terminal.projected.connectionFailure': 'The terminal connection failed.',
	'terminal.projected.connectionRecovering': 'Reconnecting…',
	'terminal.projected.disconnected': 'Disconnected',
	'terminal.projected.exited': 'Terminal exited',
	'terminal.projected.connectionRetry': 'Retry',
	'terminal.projected.machine.disconnected': 'Machine disconnected',
	'terminal.projected.machine.disconnectedDescription':
		"Programs keep running there; anything you type isn't sent. To connect the machine, select Connect on its page in Settings › Machines, or run 'orchbee machine connect'.",
	'terminal.projected.machine.givenUpDescription':
		"Orchbee stopped reconnecting to this terminal's machine and can't reach its terminals. A new terminal on the machine tries again.",
	'terminal.projected.machine.heldBySession': 'Waiting for another Session',
	'terminal.projected.machine.heldBySessionDescription':
		"The Session “{session}” still runs Orchbee {version} and keeps the machine connections. Programs keep running there; anything you type isn't sent. Once that Session updates, machines connect here by themselves. Switching to it updates it.",
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		"Another Session still runs Orchbee {version} and keeps the machine connections. Programs keep running there; anything you type isn't sent. Once that Session updates, machines connect here by themselves. Switching to an older Session updates it.",
	'terminal.projected.machine.hubElevated': 'Blocked by admin Orchbee',
	'terminal.projected.machine.hubElevatedDescription':
		"An Orchbee running as administrator on this computer, such as one opened over SSH or in an administrator terminal, keeps the machine connections, so this terminal's machine can't reconnect. Close that Orchbee, and the machine reconnects by itself. Programs keep running there; anything you type isn't sent.",
	'terminal.projected.machine.localNeedsUpdate': 'This computer needs update',
	'terminal.projected.machine.localNeedsUpdateDescription':
		"Orchbee on this terminal's machine is newer than this computer's. Programs keep running there; anything you type isn't sent. To update this computer, open Settings › About › Updates.",
	'terminal.projected.machine.needsUpdate': 'Machine needs update',
	'terminal.projected.machine.needsUpdateDescription':
		"Orchbee on this terminal's machine is older than this computer's. Programs keep running there; anything you type isn't sent. To update it, select Update on its page in Settings › Machines, or run 'orchbee machine connect --install'.",
	'terminal.projected.machine.reconnectingDescription':
		"Orchbee lost contact with this terminal's machine and is reconnecting. Programs keep running there; anything you type until then isn't sent.",
	'terminal.projected.machine.removed': 'Machine removed',
	'terminal.projected.machine.stopped': 'Stopped by {machine}',
	'terminal.projected.machine.stoppedDescription':
		'{machine} reclaimed these terminals, and the programs in them ended. A new terminal on {machine} borrows it again.',
	'terminal.projected.machine.stoppedUnnamed': 'Stopped by its machine',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'Their machine reclaimed these terminals, and the programs in them ended. A new terminal on that machine borrows it again.',
	'terminal.projected.machine.switchToSession': 'Switch to {session}',
	'terminal.projected.machine.update': 'Update',
	'terminal.projected.machine.updateThisComputer': 'Update this computer',
	'terminal.projected.machine.updating': 'Updating machine…',
	'terminal.projected.machine.updatingDescription':
		"Orchbee is updating this terminal's machine to this computer's version. Programs keep running there; anything you type until then isn't sent.",
	'terminal.projected.runtime.givenUp': "Can't reconnect",
	'terminal.projected.runtime.givenUpDescription':
		"Programs keep running, but Orchbee can't reach them. It keeps trying. Stop All Sessions and Quit stops them; the next start reopens your layout.",
	'terminal.projected.runtime.reconnectingDescription':
		"Orchbee lost contact with its terminals and is reconnecting. Programs keep running; anything you type until then isn't sent.",
	'terminal.projected.control.busy':
		"Couldn't type here: Orchbee's windows show too many terminals at once. Show fewer, then try again.",
	'terminal.projected.control.outcomeUnknown': 'Not sure it finished. Check, then try again.',
	'terminal.projected.control.refused': "Couldn't switch typing to this window.",
	'terminal.projected.control.take': 'Type here',
	'terminal.projected.control.taking': 'Switching…',
	'terminal.projected.control.viewOnly': 'View only',
	'terminal.projected.control.viewOnlyCropped': 'View only · Only part is shown',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Send your typing to this terminal. Until then only the part around the cursor is shown; scroll up to read the rest.',
	'terminal.projected.control.viewOnlyReason': 'Send your typing to this terminal.',
	'terminal.projected.quotaResume.hide': 'Hide',
	'terminal.projected.quotaResume.hideStillResumes': 'Hide and still resume',
	'terminal.projected.quotaResume.waiting':
		'Resumes {day, select, today {at {time}} other {{time}}}',
	'terminal.projected.quotaResume.sendsPrompt': 'will send: {prompt}',
	'terminal.projected.quotaResume.sendsDraft': 'will send what is in the input box',
	'terminal.projected.quotaResume.due': 'Resuming…',
	'terminal.projected.quotaResume.held': 'Waiting until you stop typing',
	'terminal.projected.quotaResume.offered':
		'Resume {day, select, today {at {time}} other {{time}}}?',
	'terminal.projected.quotaResume.offeredDue': 'Quota has reset',
	'terminal.projected.quotaResume.mayBeOld': 'this limit may be an old one',
	'terminal.projected.quotaResume.calledOff': "Won't resume: you called it off",
	'terminal.projected.quotaResume.stop.mayBeOld': "Won't resume: this limit may be an old one",
	'terminal.projected.quotaResume.stop.noTime': "Won't resume: the notice gives no time",
	'terminal.projected.quotaResume.stop.tooFar': "Won't resume: Orchbee waits 8 days at most",
	'terminal.projected.quotaResume.stop.clockChange': "Won't resume: the clocks change at that time",
	'terminal.projected.quotaResume.stop.noTimeZone':
		"Won't resume: this machine's time zone isn't known",
	'terminal.projected.quotaResume.stop.promptRemoved': "Won't resume: the prompt was removed",
	'terminal.projected.quotaResume.stop.personInput':
		"Won't resume: there was input here after the limit",
	'terminal.projected.quotaResume.stop.personBusy': "Couldn't resume: the terminal was in use",
	'terminal.projected.quotaResume.stop.scrolledAway':
		"Couldn't resume: the conversation was scrolled up",
	'terminal.projected.quotaResume.stop.notSent':
		"Couldn't resume: the prompt is typed but not sent",
	'terminal.projected.quotaResume.stop.unconfirmed':
		'It may have been sent. Check, then try again.',
	'terminal.projected.quotaResume.stop.hostTooOld':
		"Couldn't resume: an older Orchbee started this terminal",
	'terminal.projected.quotaResume.stop.notReady': "Couldn't resume: Codex took no input",
	'terminal.projected.quotaResume.callOff': "Don't resume",
	'terminal.projected.quotaResume.accept': 'Resume then',
	'terminal.projected.quotaResume.resumeAt':
		'Resume {day, select, today {at {time}} other {{time}}}',
	'terminal.projected.quotaResume.resumeNow': 'Resume now',
	'terminal.projected.quotaResume.notChanged': "Couldn't apply the change.",
	'terminal.projected.failure.control': 'Not sure it finished. Check, then try again.',
	'terminal.projected.failure.input': "Couldn't send the input.",
	'terminal.projected.failure.request': "Couldn't finish the terminal action.",
	'terminal.projected.failure.resize': "Couldn't resize the terminal.",
	'terminal.projected.failure.selection': "Couldn't update the selection.",
	'terminal.projected.runtimeFailure': 'Terminal failed',
	'terminal.projected.copy.failed': "Couldn't copy the selection.",
	'terminal.projected.clipboard.writeFailed': "Couldn't copy the text to the clipboard.",
	'terminal.projected.commandCompleted.body':
		'Command completed in {duration, number} seconds with exit code {exitCode, number}.',
	'terminal.projected.commandCompleted.title': 'Terminal command completed',
	'terminal.projected.find.close': 'Close find',
	'terminal.projected.find.idle': 'Search retained terminal output.',
	'terminal.projected.find.invalidRegex': 'Enter a valid regular expression.',
	'terminal.projected.find.label': 'Find in terminal',
	'terminal.projected.find.matchCase': 'Match case',
	'terminal.projected.find.next': 'Next match',
	'terminal.projected.find.noResults': 'No matches',
	'terminal.projected.find.placeholder': 'Find',
	'terminal.projected.find.previous': 'Previous match',
	'terminal.projected.find.result': '{current, number} of {total, number} matches',
	'terminal.projected.find.resultLimit': 'Showing the first {total, number} matches.',
	'terminal.projected.find.searching': 'Searching retained terminal output…',
	'terminal.projected.find.timeout': 'Search stopped after reaching the time limit.',
	'terminal.projected.find.unavailable': "Couldn't search the terminal output.",
	'terminal.projected.find.useRegex': 'Use regular expression',
	'terminal.projected.find.wholeWord': 'Match whole word',
	'terminal.projected.history.evicted':
		'Earlier terminal output was evicted from retained history.',
	'terminal.projected.history.range': 'Showing terminal rows {start} through {end} of {total}.',
	'terminal.projected.history.unavailable':
		'Retained terminal history is unavailable for this connection.',
	'terminal.projected.hints.active':
		'{count, plural, one {One terminal hint is active.} other {# terminal hints are active.}} Type a label or press Escape to cancel.',
	'terminal.projected.hints.failed': "Couldn't use the selected target.",
	'terminal.projected.hints.loading': 'Finding terminal hints…',
	'terminal.projected.hints.noMatches': 'No supported targets are visible in the terminal.',
	'terminal.projected.hints.stale': "Couldn't select the target: the output changed.",
	'terminal.projected.hints.unavailable': "Couldn't look for targets in the visible output.",
	'terminal.projected.input': 'Terminal input',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Down arrow',
	'terminal.projected.mobile.arrowLeft': 'Left arrow',
	'terminal.projected.mobile.arrowRight': 'Right arrow',
	'terminal.projected.mobile.arrowUp': 'Up arrow',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Terminal mobile controls',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Hide keyboard',
	'terminal.projected.mobile.keyboard.show': 'Show keyboard',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Terminal task progress',
	'terminal.projected.link.actions': 'Link actions',
	'terminal.projected.link.blocked': "Couldn't open the link: links of this kind are blocked.",
	'terminal.projected.link.copied': 'Copied',
	'terminal.projected.link.copy': 'Copy link',
	'terminal.projected.link.copyEmail': 'Copy email address',
	'terminal.projected.link.copyFailed': "Couldn't copy the link.",
	'terminal.projected.link.copyPath': 'Copy path',
	'terminal.projected.link.failed': "Couldn't open the link or file.",
	'terminal.projected.link.fileMissing': "Couldn't open the file: it doesn't exist.",
	'terminal.projected.link.fileOutside':
		"Couldn't open the file: it's outside the Workspace's current directory.",
	'terminal.projected.link.folder': "Folders can't be previewed.",
	'terminal.projected.link.onlyOn': 'Only reachable on {machine}',
	'terminal.projected.link.openEmail': 'Compose email',
	'terminal.projected.link.openFile': 'Open file',
	'terminal.projected.link.openInOrchbee': 'Open in Orchbee',
	'terminal.projected.link.openInSystemBrowser': 'Open in system browser',
	'terminal.projected.link.openUrl': 'Open link',
	'terminal.projected.link.shortcut': '{modifier} + Click',
	'terminal.projected.link.stale': "Couldn't open the target: it changed.",
	'terminal.projected.paste.failed': "Couldn't paste the clipboard text.",
	'terminal.projected.paste.sendFailed':
		"Couldn't paste: the files didn't reach this terminal's machine.",
	'terminal.projected.paste.sending': "Sending to this terminal's machine…",
	'terminal.projected.paste.sendNoSpace':
		"Couldn't paste: this terminal's machine is out of disk space.",
	'terminal.projected.paste.sendTooLarge':
		"Couldn't paste: a paste to another machine carries at most 64 MB.",
	'terminal.projected.paste.sendUnreadable':
		"Couldn't paste: a file couldn't be read. Folders can't be pasted to another machine.",
	'terminal.projected.pasteReview.cancel': 'Cancel',
	'terminal.projected.pasteReview.confirm': 'Paste',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# control character will} other {# control characters will}} be replaced with spaces.',
	'terminal.projected.pasteReview.description':
		'Review this text before sending it to the terminal.',
	'terminal.projected.pasteReview.multiline':
		'This paste contains multiple lines and may run multiple commands.',
	'terminal.projected.pasteReview.original': 'Original paste text',
	'terminal.projected.pasteReview.title': 'Review terminal paste',
	'terminal.projected.pasteReview.truncated': 'Preview truncated.',
	'terminal.projected.screen': 'Terminal screen',
	'terminal.projected.selection.evicted':
		'The terminal selection was evicted from retained history.',
	'terminal.projected.launch.close': 'Close',
	'terminal.projected.launch.directoryInaccessible':
		"{place, select, local {This folder cannot be accessed.} named {This folder cannot be accessed on {machine}.} other {This folder cannot be accessed on this terminal's machine.}}",
	'terminal.projected.launch.directoryMissing':
		"{place, select, local {This folder does not exist.} named {This folder does not exist on {machine}.} other {This folder does not exist on this terminal's machine.}}",
	'terminal.projected.launch.executableFailed':
		"Couldn't start the program. Check that the file exists and is accessible.",
	'terminal.projected.launch.failed': "Couldn't create the terminal",
	'terminal.projected.launch.notADirectory':
		"{place, select, local {This path is not a folder.} named {This path is not a folder on {machine}.} other {This path is not a folder on this terminal's machine.}}",
	'terminal.projected.newTab': 'New Tab',
	'terminal.projected.newChildTerminal': 'New child terminal',
	'terminal.projected.launch.shellFailed':
		"Couldn't start the shell. Check its launch profile and working directory.",
	'terminal.projected.launch.unavailable': 'Terminal unavailable',
	'terminal.projected.heldRestore.title': 'Folder unavailable',
	'terminal.projected.heldRestore.retry': 'Retry',
	'terminal.projected.heldRestore.startInHome': 'Start in home folder',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {Terminal exited before the restart · code {code}} signaled {Terminal ended before the restart · signal {signal}} failed {Terminal stopped before the restart after a runtime failure} other {Terminal ended before the restart · exit code unavailable}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Reopen',
	'terminal.projected.display.failed': "Couldn't show this terminal",
	'terminal.projected.display.failedDescription':
		'The terminal keeps running. Retry to show it again.',
	'terminal.projected.display.retry': 'Retry',
} as const;

export type ProjectedTerminalMessageId = keyof typeof enUSProjectedTerminalMessages;
