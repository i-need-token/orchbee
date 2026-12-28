/** How long copying a path waits for the file it names to be found, in ms. */
const FINDING_MILLISECONDS = 300;
/** A path from a drive on, which only a Windows machine has and writes with `\`. */
const DRIVE_PATH = /^[a-z]:[\\/]/iu;

/**
 * What copying a file's path gives, read once the person asks for the copy: the whole path that
 * `finding` tells, or the path as `written` where it tells none, or none soon. The finding starts as
 * the copy is offered, so that it mostly is over by then.
 */
export function pathToCopy(
	written: string,
	finding: Promise<string | null>,
): () => Promise<string> {
	const found = finding.catch(() => null);
	return async () => {
		const late = new Promise<null>((resolve) => {
			setTimeout(() => resolve(null), FINDING_MILLISECONDS);
		});
		const path = await Promise.race([found, late]);
		return path ?? (DRIVE_PATH.test(written) ? written.replaceAll('/', '\\') : written);
	};
}
