/** What each version changed: its page in About and the line that says an update is done. */
export const enUSReleaseNotesMessages = {
	'releaseNotes.about.description': 'What each version added, improved and fixed.',
	'releaseNotes.about.open': 'View',
	'releaseNotes.close': 'Close',
	'releaseNotes.kind.fixed': 'Fixed',
	'releaseNotes.kind.improved': 'Improved',
	'releaseNotes.kind.new': 'New',
	'releaseNotes.title': "What's new",
	'releaseNotes.unreadable': "Couldn't load what's new.",
	'releaseNotes.updated': 'Updated to {version}',
	'releaseNotes.version.running': 'Current version',
	'releaseNotes.version.waiting': 'New version',
	'releaseNotes.viewAll': 'View all',
} as const;

export type ReleaseNotesMessageId = keyof typeof enUSReleaseNotesMessages;
