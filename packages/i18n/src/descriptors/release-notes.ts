import { defineMessages } from 'react-intl';

import { enUSReleaseNotesMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSReleaseNotesMessages);

/**
 * What each version changed: its page in About, the line that says an update is done, and the card
 * of a version that waits or installed itself.
 */
export const releaseNotesMessages = defineMessages({
	aboutDescription: message(
		'releaseNotes.about.description',
		'Description of the row in Settings › About whose button opens the page that lists every version.',
	),
	aboutOpen: message(
		'releaseNotes.about.open',
		'Button of the row in Settings › About that opens the page of what each version changed.',
	),
	close: message(
		'releaseNotes.close',
		'Button beside “View all” on the card that says Orchbee was updated as it was opened and what is new; the card and its sign go for good.',
	),
	kindFixed: message(
		'releaseNotes.kind.fixed',
		'Heading over what a version fixed. Beside “New” and “Improved”.',
	),
	kindImproved: message(
		'releaseNotes.kind.improved',
		'Heading over what a version improved. Beside “New” and “Fixed”.',
	),
	kindNew: message(
		'releaseNotes.kind.new',
		'Heading over what a version added. Beside “Improved” and “Fixed”.',
	),
	title: message(
		'releaseNotes.title',
		'Name of the page that lists what each version changed, of its row in Settings › About, and of the button that opens it after an update.',
	),
	unreadable: message(
		'releaseNotes.unreadable',
		'Stands on the page of what each version changed when its text could not be loaded.',
	),
	updated: message(
		'releaseNotes.updated',
		'Notice at the foot of the window, once after an update; a button named “What’s new” follows it. Also the name of the sign that Orchbee was updated as it was opened, and the title of its card, over what is new. `version` is such as 0.1.0-beta.37.',
	),
	versionRunning: message(
		'releaseNotes.version.running',
		'Quiet mark after the number of the version that runs, in the list of versions.',
	),
	versionWaiting: message(
		'releaseNotes.version.waiting',
		'Quiet mark after the number of a newer version that waits to be taken, in the list of versions; an Update button ends its line.',
	),
	viewAll: message(
		'releaseNotes.viewAll',
		'Button beside Update on the card of a newer version that waits, or beside Close on the card of one that installed itself, which names up to eight of its changes; it opens the page of everything each version changed.',
	),
});
