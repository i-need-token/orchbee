/** The build a window is, the version it runs, null where that is not known, and the system it runs on. */
export interface WorkbenchClientBuild {
	readonly distribution: 'development' | 'release' | 'test';
	readonly system: 'linux' | 'macos' | 'windows';
	readonly version: string | null;
}
