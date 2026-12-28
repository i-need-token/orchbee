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
		'Shown when ORCHBEE_HOME, the environment variable that names the data folder, holds no path Orchbee can use. system is windows, macos or linux; ORCHBEE_HOME and the example paths are not translated.',
	),
	homeVariableInvalid: message(
		'desktop.window.homeVariableInvalid',
		'Shown when variable, the environment variable that names the home folder the data folder sits in (USERPROFILE on Windows, HOME elsewhere), holds no path Orchbee can use. system is windows, macos or linux; variable and the example paths are not translated.',
	),
	olderSessionConsoleClose: message(
		'desktop.window.olderSessionConsoleClose',
		'The last line of the window where the Orchbee that started a Session too old for this Desktop stops it, once that Orchbee refused, as after a mistyped Session name; the key closes the window. system is macos, where the key is Return, or linux.',
	),
	placementNewer: message('desktop.window.placementNewer'),
	placementNotUpdated: message('desktop.window.placementNotUpdated'),
	recordNoticeClose: message('desktop.window.recordNoticeClose'),
	startFailed: message(
		'desktop.window.startFailed',
		'The body of the error dialog shown when Orchbee fails while it starts, before its window opens.',
	),
	startFailedTitle: message('desktop.window.startFailedTitle'),
	systemPermissionAutomation: message(
		'desktop.window.systemPermission.automation',
		"The reason in macOS's own question whether Orchbee may control another application, below a title that names both. A script run in one of Orchbee's terminals is what asks.",
	),
	systemPermissionCamera: message(
		'desktop.window.systemPermission.camera',
		"The reason in macOS's own question whether Orchbee may use the camera, below a title that names Orchbee. A terminal here is one of Orchbee's.",
	),
	systemPermissionMicrophone: message(
		'desktop.window.systemPermission.microphone',
		"The reason in macOS's own question whether Orchbee may use the microphone, below a title that names Orchbee. A terminal here is one of Orchbee's.",
	),
	toggleFullScreen: message('desktop.window.action.toggleFullScreen'),
	toggleMaximized: message('desktop.window.action.toggleMaximized'),
	updating: message(
		'desktop.window.updating',
		'The one line of the small window that stands in for the window while opening Orchbee installs version, which waited downloaded.',
	),
});
