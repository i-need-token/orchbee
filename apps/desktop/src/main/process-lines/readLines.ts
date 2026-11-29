/**
 * Calls `line` with each LF-ended UTF-8 line of `stream` up to `bound` bytes, and `dropped` for a
 * longer one, which is discarded up to its LF. An unended last line is no line.
 */
export function readLines(
	stream: NodeJS.ReadableStream,
	bound: number,
	line: (text: string) => void,
	dropped: () => void,
): void {
	let pending: Buffer[] = [];
	let length = 0;
	let discarding = false;
	stream.on('data', (chunk: Buffer) => {
		let rest = chunk;
		for (let end = rest.indexOf(0x0a); end !== -1; end = rest.indexOf(0x0a)) {
			const head = rest.subarray(0, end);
			rest = rest.subarray(end + 1);
			if (!discarding && length + head.length <= bound) {
				line(Buffer.concat([...pending, head]).toString('utf8'));
			} else {
				dropped();
			}
			pending = [];
			length = 0;
			discarding = false;
		}
		if (discarding) return;
		if (length + rest.length > bound) {
			pending = [];
			length = 0;
			discarding = true;
			return;
		}
		pending.push(rest);
		length += rest.length;
	});
}
