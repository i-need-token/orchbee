import type { FilePicker, FilePickerPort, FileResult } from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { CANCELLED } from './server-file-exchange';

type SessionRun = <Value>(
	signal: AbortSignal,
	request: (combined: AbortSignal) => Promise<FileResult<Value>>,
) => Promise<FileResult<Value>>;

/**
 * Pickers over a Server connection, each a picker session of the connection under an ID the Client
 * chose. One opened while its caller gave up is closed once it opens; a closed one lists nothing.
 */
export class ServerFilePickers implements FilePickerPort {
	readonly #channel: ServerFileChannel;
	readonly #run: SessionRun;
	readonly #workspaceId: string;

	constructor(channel: ServerFileChannel, workspaceId: string, run: SessionRun) {
		this.#channel = channel;
		this.#run = run;
		this.#workspaceId = workspaceId;
	}

	async open(signal: AbortSignal): Promise<FileResult<FilePicker>> {
		const channel = this.#channel;
		const workspaceId = this.#workspaceId;
		const picker = String(channel.nextSession());
		const opened = await this.#run(signal, (combined) =>
			channel.request(
				FILES_OPERATIONS['picker.open'].encode({ op: 'picker.open', picker, workspaceId }),
				(answer) => FILES_OPERATIONS['picker.open'].decode(answer),
				{ signal: combined },
			),
		);
		let closed = false;
		const close = (): void => {
			if (closed) return;
			closed = true;
			void channel.request(
				FILES_OPERATIONS['picker.close'].encode({ op: 'picker.close', picker, workspaceId }),
				(answer) => FILES_OPERATIONS['picker.close'].decode(answer),
				{},
			);
		};
		if (opened.kind === 'error') {
			// A picker given up on may have opened all the same.
			if (opened.error.code === 'cancelled') close();
			return opened;
		}
		return {
			kind: 'ok',
			value: {
				close,
				home: opened.value.home,
				list: (path, cursor, listing) =>
					closed
						? Promise.resolve(CANCELLED)
						: this.#run(listing, (combined) =>
								channel.request(
									FILES_OPERATIONS['picker.list'].encode({
										cursor: cursor ?? undefined,
										op: 'picker.list',
										path,
										picker,
										workspaceId,
									}),
									(answer) => FILES_OPERATIONS['picker.list'].decode(answer),
									{ signal: combined },
								),
							),
				roots: opened.value.roots,
			},
		};
	}
}
