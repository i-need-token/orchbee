/** The version this device was updated to, until its window has told the person so. */
export interface WorkbenchUpdatedVersion {
	/** The person read of the version, or went to see what it changed. */
	readonly told: () => void;
	readonly version: string;
}
