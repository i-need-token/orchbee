import {
	ForkedRecordFile,
	type ForkedRecordPart,
	type LiveRecordFile,
} from '../../../agent-transcripts';
import type {
	ServerAgentRecordFollow,
	ServerAgentRecordState,
	ServerConversationRecordOptions,
} from '../ServerAgentConversations';
import { ServerAgentRecord } from './ServerAgentRecord';

/** One file of the record as its follow last told it; null before it has. */
class FollowedFile {
	state: ServerAgentRecordState | null = null;
	readonly #record: ServerAgentRecord;

	constructor(
		{ connection, presentationId, remote }: ServerConversationRecordOptions,
		path: string,
		changed: () => void,
	) {
		this.#record = new ServerAgentRecord({
			changed: (state) => {
				this.state = state;
				changed();
			},
			connection,
			path,
			presentationId,
			remote,
		});
	}

	close(): void {
		this.#record.close();
	}

	retry(): void {
		this.#record.retry();
	}
}

/**
 * Follows the record of one conversation while a view shows it: the Agent's one file, or for a
 * conversation forked from others the parts of theirs it goes on from and its own file after them,
 * which the view reads as one file that grows.
 */
export class ServerConversationRecord implements ServerAgentRecordFollow {
	readonly #earlier: readonly FollowedFile[];
	/** The one file they make up, which another takes over once another file holds any of them. */
	#forked: { own: LiveRecordFile | null; readonly record: ForkedRecordFile } | null = null;
	readonly #options: ServerConversationRecordOptions;
	#own: FollowedFile | null = null;
	#parts: readonly ForkedRecordPart[] = [];

	constructor(options: ServerConversationRecordOptions) {
		this.#options = options;
		this.#earlier = options.earlier.map(({ path }) => this.#follow(path));
		if (options.path !== null) this.#own = this.#follow(options.path);
	}

	starts(path: string): void {
		this.#own ??= this.#follow(path);
	}

	retry(): void {
		for (const file of this.#earlier) file.retry();
		this.#own?.retry();
	}

	close(): void {
		for (const file of this.#earlier) file.close();
		this.#own?.close();
	}

	#follow(path: string): FollowedFile {
		return new FollowedFile(this.#options, path, () => this.#tell());
	}

	#tell(): void {
		const { changed, earlier, path } = this.#options;
		const own = this.#own?.state ?? null;
		if (own !== null && (earlier.length === 0 || own.kind !== 'file')) {
			changed(own);
			return;
		}
		const parts: ForkedRecordPart[] = [];
		for (const [index, { bytes, conversationId }] of earlier.entries()) {
			const state = this.#earlier[index]?.state ?? null;
			if (state === null) return;
			if (state.kind !== 'file') {
				changed(state);
				return;
			}
			parts.push({ bytes, conversationId, file: state.file });
		}
		// A conversation that has a file of its own shows whole at once.
		if (own === null && path !== null) return;
		const same = parts.every(({ file }, index) => file === this.#parts[index]?.file);
		let forked = this.#forked;
		if (forked === null || !same || (forked.own !== null && forked.own !== own?.file)) {
			forked = { own: null, record: new ForkedRecordFile(parts) };
			this.#forked = forked;
			this.#parts = parts;
		}
		if (own !== null) {
			forked.own = own.file;
			forked.record.goOn(own.file);
		}
		const { before } = forked.record;
		changed({ before, file: forked.record, kind: 'file', size: before + (own?.size ?? 0) });
	}
}
