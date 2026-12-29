export {
	DESKTOP_DISTRIBUTION_DESCRIPTOR_FILE_NAME,
	createDesktopDevelopmentScope,
	parseDesktopDistributionDescriptor,
	resolveDesktopCheckoutName,
	resolveDesktopDistributionDescriptor,
	resolveDesktopDevelopmentApplicationName,
	resolveDesktopDistributionProfile,
	resolveDesktopSessionName,
} from './desktop-distribution-profile';
export type { DesktopDistributionProfile } from './desktop-distribution-profile';
export { electronProgramPath } from './electron-file-privileges';
export { electronGrantsFilePrivileges } from './electronGrantsFilePrivileges';
