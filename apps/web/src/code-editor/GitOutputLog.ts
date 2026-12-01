import type { FileResult, GitPort } from '../file-session';

const MEBIBYTE = 1024 * 1024;
/** The text is cut to its last mebibyte, as much as Git's process keeps, once it holds twice that. */
const MAXIMUM_LENGTH = 2 * MEBIBYTE;
const KEPT_LENGTH = MEBIBYTE;

/**
 * What a Workspace's Git ran and wrote, as far as it was read: each read goes on where the last one
 * ended. A process of Git's that started again writes a log of its own, which follows what the one
 * before it wrote.
 */
export class GitOutputLog {
	#cursor: string | null = null;
	readonly #output: GitPort['output'];
	#text = '';

	public constructor(output: GitPort['output']) {
		this.#output = output;
	}

	public get text(): string {
		return this.#text;
	}

	/** Reads what Git wrote up to now. Reads may overlap, as each page is taken once. */
	public async read(signal: AbortSignal): Promise<FileResult<null>> {
		for (;;) {
			const asked = this.#cursor;
			const page = await this.#output(asked, signal);
			if (page.kind === 'error') return page;
			// Another read took what follows the same place.
			if (this.#cursor !== asked) continue;
			const { cursor, text } = page.value;
			if (asked !== null && BigInt(cursor) < BigInt(asked)) {
				this.#cursor = null;
				continue;
			}
			this.#cursor = cursor;
			if (text === '') return { kind: 'ok', value: null };
			this.#append(text);
		}
	}

	#append(text: string): void {
		const whole = this.#text + text;
		if (whole.length <= MAXIMUM_LENGTH) {
			this.#text = whole;
			return;
		}
		const start = whole.length - KEPT_LENGTH;
		const lineBreak = whole.indexOf('\n', start);
		this.#text = whole.slice(lineBreak < 0 ? start : lineBreak + 1);
	}
}
