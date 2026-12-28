/** The version this device was updated to, until its window has told the person so. */
export interface WorkbenchUpdatedVersion {
	/**
	 * Whether it installed itself as Orchbee opened. Nobody asked for that update or read what it
	 * brings, so a sign on the rail keeps it until the person has looked, where the update they asked
	 * for has a line that leaves by itself.
	 */
	readonly installedOnOpening: boolean;
	/** The version the device was last told of; null where it kept no record yet. */
	readonly since: string | null;
	/** The person read of the version, or went to see what it changed. */
	readonly told: () => void;
	readonly version: string;
}
