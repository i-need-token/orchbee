export {
	DesktopWindowUpdate,
	type DesktopWindowUpdateFocus,
	type DesktopWindowUpdatePort,
} from './DesktopWindowUpdate';
export { installReadyVersion } from './installReadyVersion';
export { locateStopClient, openStopConsole } from './older-session-console';
export { readReleaseStore } from './readReleaseStore';
export { watchReleaseStore } from './watchReleaseStore';
export {
	locateWindowDesktopRoot,
	readFallbackFromVersion,
	resolvePosixReleaseStoreRoot,
	windowVersionResources,
} from './window-update-offer';
export {
	givesWayToReplacedVersion,
	readRelaunchPlace,
	relaunchWindow,
	takeRelaunchAnnouncement,
} from './window-relaunch';
export { discardSetupLaunch, takeSetupLaunch } from './setup-launch';
