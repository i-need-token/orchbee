import { defineMessages } from 'react-intl';

import { enUSDesktopWindowMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSDesktopWindowMessages);

export const desktopWindowMessages = defineMessages({
	category: message('desktop.window.category'),
	crashedClose: message('desktop.window.crashedClose'),
	crashedDetail: message('desktop.window.crashedDetail'),
	crashedReopen: message('desktop.window.crashedReopen'),
	crashedTitle: message('desktop.window.crashedTitle'),
	dataFolderLayoutNewer: message('desktop.window.dataFolderLayoutNewer'),
	dataFolderLayoutNewerUnnamed: message('desktop.window.dataFolderLayoutNewerUnnamed'),
	dataFolderNotCreated: message(
		'desktop.window.dataFolderNotCreated',
		'Orchbee could not create or prepare the data folder for a reason it does not name. root is the folder, which is not translated.',
	),
	dataFolderRefused: message('desktop.window.dataFolderRefused'),
	dataFolderUnreadable: message('desktop.window.dataFolderUnreadable'),
	dataFolderVariableInvalid: message(
		'desktop.window.dataFolderVariableInvalid',
		'variable is the name of an environment variable, such as ORCHBEE_HOME, which is not translated.',
	),
	placementNewer: message('desktop.window.placementNewer'),
	placementNotUpdated: message('desktop.window.placementNotUpdated'),
	recordNoticeClose: message('desktop.window.recordNoticeClose'),
	startFailed: message(
		'desktop.window.startFailed',
		'The body of the error dialog shown when Orchbee fails while it starts, before its window opens.',
	),
	startFailedTitle: message('desktop.window.startFailedTitle'),
	toggleFullScreen: message('desktop.window.action.toggleFullScreen'),
	toggleMaximized: message('desktop.window.action.toggleMaximized'),
});
