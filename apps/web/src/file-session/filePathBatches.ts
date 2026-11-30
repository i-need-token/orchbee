interface FilePathBatchOptions {
	/** Paths each request names besides these, such as the folder a move goes to. */
	readonly beside?: readonly string[] | undefined;
	/** How many paths a request takes at most; most take 256, `git.check-ignore` 1,000. */
	readonly most?: number | undefined;
}

/** The paths one request names at most, by the backend's bound. */
const PATHS_PER_REQUEST = 256;
/** Room for a request's paths in its 16 KiB record, after its other members. */
const PATH_BYTES_PER_REQUEST = 16_384 - 512;

const pathEncoder = new TextEncoder();

/** A path's bytes in a request's record, with the comma after it. */
function pathBytes(path: string): number {
	return pathEncoder.encode(JSON.stringify(path)).byteLength + 1;
}

/**
 * Splits paths into the lists that requests carry, each within the count and the record size one
 * request may have. A path too long for any request stands alone, and its request is refused.
 */
export function filePathBatches(
	paths: readonly string[],
	{ beside = [], most = PATHS_PER_REQUEST }: FilePathBatchOptions = {},
): readonly (readonly string[])[] {
	const room = PATH_BYTES_PER_REQUEST - beside.reduce((total, path) => total + pathBytes(path), 0);
	const batches: string[][] = [];
	let batch: string[] = [];
	let bytes = 0;
	for (const path of paths) {
		const size = pathBytes(path);
		if (batch.length > 0 && (batch.length === most || bytes + size > room)) {
			batches.push(batch);
			batch = [];
			bytes = 0;
		}
		batch.push(path);
		bytes += size;
	}
	if (batch.length > 0) batches.push(batch);
	return batches;
}
