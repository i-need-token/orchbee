import { defineMessages } from 'react-intl';

import { enUSWebPagesMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSWebPagesMessages);

/** A web page's copy: its menus, its card and its address bar. */
export const webPageMessages = defineMessages({
	category: message('webPages.category'),
	copyUrl: message('webPages.copyUrl'),
	openInSystemBrowser: message('webPages.openInSystemBrowser'),
	openInSystemBrowserOnlyOn: message('webPages.openInSystemBrowser.onlyOn'),
	profile: message('webPages.profile'),
	temporaryProfile: message('webPages.profile.temporary'),
});
