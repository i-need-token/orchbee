export {
	DesktopWindowUpdate,
	type DesktopWindowUpdateFocus,
	type DesktopWindowUpdatePort,
} from './DesktopWindowUpdate';
export { FileDesktopUpdateRecord } from './FileDesktopUpdateRecord';
export { installOnOpening } from './installOnOpening';
export { installReadyVersion } from './installReadyVersion';
export { locateStopClient, openStopConsole } from './older-session-console';
export { openWaitingVersion } from './openWaitingVersion';
export { readReleaseStore } from './readReleaseStore';
export { startPreparingLauncher } from './startPreparingLauncher';
export { UpdatingWindow } from './UpdatingWindow';
export { watchReleaseStore } from './watchReleaseStore';
export {
	locateWindowDesktopRoot,
	readFallbackFromVersion,
	resolvePosixReleaseStoreRoot,
	windowVersionResources,
} from './window-update-offer';
export {
	givesWayToReplacedVersion,
	isRelaunched,
	readRelaunchPlace,
	relaunchWindow,
	takeRelaunchAnnouncement,
} from './window-relaunch';
export { discardSetupLaunch, takeSetupLaunch } from './setup-launch';
