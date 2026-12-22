import type { ProjectedTerminalFileTransfer } from '../terminal-projection';
import {
	type ClientServerFileOutcome,
	type ClientServerFileRecord,
	type ClientServerResponse,
	MAXIMUM_FILE_CHUNK_BYTES,
	createClientServerRequestId,
	encodeClientServerFile,
} from './client-server-carrier';

type TransferFailed = Extract<ProjectedTerminalFileTransfer, { readonly kind: 'failed' }>;

/** Where one file was stored on the terminal's machine, or why it was not. */
export type StoredTerminalFile =
	| { readonly kind: 'stored'; readonly path: string; readonly pathStyle: 'posix' | 'windows' }
	| TransferFailed;

interface TerminalFileSending {
	/** The viewer of the terminal, which names the machine that keeps the file. */
	readonly attachmentId: string;
	/** Sends one record on the viewer's lane. */
	readonly exchange: (record: Uint8Array) => Promise<ClientServerResponse>;
	readonly file: File;
	/** Whether the transfer still has a use, asked before each chunk. */
	readonly going: () => boolean;
	/** Hears the share of the file stored so far, from 0 to 1. */
	readonly progress?: ((share: number) => void) | undefined;
}

export const FILE_TRANSFER_UNAVAILABLE: TransferFailed = { kind: 'failed', reason: 'unavailable' };
const FILE_TRANSFER_UNREADABLE: TransferFailed = { kind: 'failed', reason: 'unreadable' };
const BUSY_RETRY_DELAYS_MILLISECONDS = [4, 8, 16, 32, 64, 128, 256] as const;
const utf8Encoder = new TextEncoder();

/** A file's name as its record carries it; one the record cannot carry leaves the Worker to name it. */
function recordFileName(name: string): string {
	return name.includes('\0') || utf8Encoder.encode(name).byteLength > 1024 ? '' : name;
}

/** A file's content kind as its record carries it, or none. */
function recordMediaType(type: string): string {
	return /^[\x21-\x7e]{0,127}$/u.test(type) ? type : '';
}

/** A busy Server took nothing, so each retry sends the chunk again with a new request ID. */
async function submitChunk(
	{ exchange, going }: TerminalFileSending,
	record: Omit<ClientServerFileRecord, 'requestId'>,
): Promise<ClientServerFileOutcome> {
	const submit = async (): Promise<ClientServerFileOutcome> => {
		const response = await exchange(
			encodeClientServerFile({ ...record, requestId: createClientServerRequestId() }),
		);
		if (response.kind !== 'terminal.file.result') {
			throw new Error('The Server answered a file chunk with another message.');
		}
		return response.outcome;
	};
	for (const wait of BUSY_RETRY_DELAYS_MILLISECONDS) {
		const outcome = await submit();
		if (outcome.kind !== 'unavailable' || outcome.reason !== 'server-busy') return outcome;
		await new Promise((resolve) => setTimeout(resolve, wait));
		if (!going()) return outcome;
	}
	return await submit();
}

/**
 * Stores one file on the machine of the terminal a viewer shows, one chunk at a time, each answered
 * before the next, so a transfer never holds more than a chunk of the lane's way. A chunk the Server
 * was too busy to take goes again; any other refusal ends the transfer, and a later one to that
 * machine deletes the partial copy once it is an hour old. The machine keeps the file for a week.
 */
export async function sendTerminalFile(sending: TerminalFileSending): Promise<StoredTerminalFile> {
	const { attachmentId, file, going, progress } = sending;
	const record = {
		attachmentId,
		mediaType: recordMediaType(file.type),
		name: recordFileName(file.name),
		size: file.size,
		transferId: createClientServerRequestId(),
	};
	for (let offset = 0; ;) {
		if (!going()) return FILE_TRANSFER_UNAVAILABLE;
		const end = Math.min(record.size, offset + MAXIMUM_FILE_CHUNK_BYTES);
		let content: Uint8Array;
		try {
			content = new Uint8Array(await file.slice(offset, end).arrayBuffer());
		} catch {
			return FILE_TRANSFER_UNREADABLE;
		}
		// A file that changed while it was read is not sent as part old and part new.
		if (content.byteLength !== end - offset) return FILE_TRANSFER_UNREADABLE;
		const outcome = await submitChunk(sending, { ...record, content, offset });
		const last = end === record.size;
		if (outcome.kind === 'accepted' && !last) {
			offset = end;
			progress?.(offset / record.size);
			continue;
		}
		if (outcome.kind === 'stored' && last) {
			return { kind: 'stored', path: outcome.path, pathStyle: outcome.pathStyle };
		}
		if (outcome.kind === 'failed' && outcome.reason === 'no-space') {
			return { kind: 'failed', reason: 'no-space' };
		}
		return FILE_TRANSFER_UNAVAILABLE;
	}
}
