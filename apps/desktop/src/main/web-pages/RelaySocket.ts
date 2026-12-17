import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

/** RFC 6455's key suffix for the handshake's answer. */
const ACCEPT_SUFFIX = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
/** The most bytes of one message a program sends, its frames together. */
const MAXIMUM_MESSAGE_BYTES = 32 * 1024 * 1024;
/** The most bytes a connection holds unsent; a program that reads no more is let go. */
const MAXIMUM_UNSENT_BYTES = 64 * 1024 * 1024;
/** How long a closing connection waits for its program's close before it ends. */
const CLOSE_MILLISECONDS = 1_000;

const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_BINARY = 0x2;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

const CLOSE_NORMAL = 1000;
const CLOSE_PROTOCOL_ERROR = 1002;
const CLOSE_UNSUPPORTED = 1003;
const CLOSE_INVALID_TEXT = 1007;
const CLOSE_TOO_BIG = 1009;

const TEXT = new TextDecoder('utf-8', { fatal: true });

/** What a connection tells its owner: each message its program sent, and its end. */
export interface RelaySocketListener {
	message(text: string): void;
	closed(): void;
}

/**
 * The server side of one WebSocket connection of a debug connection's program (RFC 6455): text
 * messages only, as the DevTools protocol sends, masked frames from the program, no extensions, and
 * bounds on what it sends and leaves unread.
 */
export class RelaySocket {
	readonly #socket: Duplex;
	readonly #listener: RelaySocketListener;
	readonly #chunks: Buffer[] = [];
	#buffered = 0;
	/** The frames of a message that has not ended yet, or null between messages. */
	#fragments: Buffer[] | null = null;
	#fragmentBytes = 0;
	#closed = false;

	private constructor(socket: Duplex, head: Buffer, listener: RelaySocketListener) {
		this.#socket = socket;
		this.#listener = listener;
		socket.on('data', (chunk: Buffer) => this.#received(chunk));
		socket.on('error', () => socket.destroy());
		socket.on('close', () => this.#end());
		// What came with the handshake is read once the owner holds the connection.
		if (head.length > 0) queueMicrotask(() => this.#received(head));
	}

	/**
	 * Answers the WebSocket handshake of `request` on `socket` and gives its connection, or answers
	 * a request that is no WebSocket handshake with 400 and gives null.
	 */
	static accept(
		request: IncomingMessage,
		socket: Duplex,
		head: Buffer,
		listener: RelaySocketListener,
	): RelaySocket | null {
		const key = request.headers['sec-websocket-key'];
		if (
			typeof key !== 'string' ||
			!/^[A-Za-z0-9+/]{22}==$/u.test(key) ||
			request.headers.upgrade?.toLowerCase() !== 'websocket' ||
			request.headers['sec-websocket-version'] !== '13'
		) {
			socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
			return null;
		}
		const accept = createHash('sha1')
			.update(key + ACCEPT_SUFFIX)
			.digest('base64');
		socket.write(
			'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
				`Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
		);
		return new RelaySocket(socket, head, listener);
	}

	send(text: string): void {
		if (this.#closed) return;
		this.#write(OPCODE_TEXT, Buffer.from(text, 'utf8'));
		// A program that stops reading would hold the page's output without bound.
		if (this.#socket.writableLength > MAXIMUM_UNSENT_BYTES) this.#socket.destroy();
	}

	/** Closes the connection with `code`, ending it once the program answers or a moment passes. */
	close(code = CLOSE_NORMAL): void {
		if (this.#closed) return;
		const payload = Buffer.alloc(2);
		payload.writeUInt16BE(code, 0);
		this.#write(OPCODE_CLOSE, payload);
		this.#socket.end();
		const timer = setTimeout(() => this.#socket.destroy(), CLOSE_MILLISECONDS);
		timer.unref();
		this.#end();
	}

	#end(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#chunks.length = 0;
		this.#buffered = 0;
		this.#fragments = null;
		this.#listener.closed();
	}

	#received(chunk: Buffer): void {
		if (this.#closed) return;
		this.#chunks.push(chunk);
		this.#buffered += chunk.length;
		this.#read();
	}

	/** Reads every whole frame received so far. */
	#read(): void {
		while (!this.#closed && this.#buffered >= 2) {
			const head = this.#peek(Math.min(this.#buffered, 14));
			const first = head.readUInt8(0);
			const second = head.readUInt8(1);
			const final = (first & 0x80) !== 0;
			const opcode = first & 0x0f;
			const control = opcode >= OPCODE_CLOSE;
			let length = second & 0x7f;
			let offset = 2;
			if (length === 126) {
				if (head.length < 4) return;
				length = head.readUInt16BE(2);
				offset = 4;
			} else if (length === 127) {
				if (head.length < 10) return;
				const long = head.readBigUInt64BE(2);
				if (long > BigInt(MAXIMUM_MESSAGE_BYTES)) {
					this.close(CLOSE_TOO_BIG);
					return;
				}
				length = Number(long);
				offset = 10;
			}
			// A program masks every frame, negotiates no extension, and sends whole control frames.
			if (
				(first & 0x70) !== 0 ||
				(second & 0x80) === 0 ||
				(control && (!final || length > 125)) ||
				![
					OPCODE_CONTINUATION,
					OPCODE_TEXT,
					OPCODE_BINARY,
					OPCODE_CLOSE,
					OPCODE_PING,
					OPCODE_PONG,
				].includes(opcode)
			) {
				this.close(CLOSE_PROTOCOL_ERROR);
				return;
			}
			if (!control && this.#fragmentBytes + length > MAXIMUM_MESSAGE_BYTES) {
				this.close(CLOSE_TOO_BIG);
				return;
			}
			if (this.#buffered < offset + 4 + length) return;
			this.#take(offset);
			const mask = this.#take(4);
			const payload = this.#take(length);
			for (let index = 0; index < length; index += 1) {
				payload.writeUInt8(payload.readUInt8(index) ^ mask.readUInt8(index & 3), index);
			}
			this.#frame(final, opcode, payload);
		}
	}

	#frame(final: boolean, opcode: number, payload: Buffer): void {
		switch (opcode) {
			case OPCODE_CLOSE:
				this.close(CLOSE_NORMAL);
				return;
			case OPCODE_PING:
				this.#write(OPCODE_PONG, payload);
				return;
			case OPCODE_PONG:
				return;
			case OPCODE_BINARY:
				this.close(CLOSE_UNSUPPORTED);
				return;
			case OPCODE_TEXT:
				if (this.#fragments !== null) {
					this.close(CLOSE_PROTOCOL_ERROR);
					return;
				}
				this.#fragments = [payload];
				this.#fragmentBytes = payload.length;
				break;
			default:
				if (this.#fragments === null) {
					this.close(CLOSE_PROTOCOL_ERROR);
					return;
				}
				this.#fragments.push(payload);
				this.#fragmentBytes += payload.length;
		}
		if (!final) return;
		const message = Buffer.concat(this.#fragments ?? [], this.#fragmentBytes);
		this.#fragments = null;
		this.#fragmentBytes = 0;
		let text: string;
		try {
			text = TEXT.decode(message);
		} catch {
			this.close(CLOSE_INVALID_TEXT);
			return;
		}
		this.#listener.message(text);
	}

	#write(opcode: number, payload: Buffer): void {
		if (this.#socket.destroyed || this.#socket.writableEnded) return;
		const length = payload.length;
		let head: Buffer;
		if (length < 126) {
			head = Buffer.alloc(2);
			head.writeUInt8(length, 1);
		} else if (length < 65_536) {
			head = Buffer.alloc(4);
			head.writeUInt8(126, 1);
			head.writeUInt16BE(length, 2);
		} else {
			head = Buffer.alloc(10);
			head.writeUInt8(127, 1);
			head.writeBigUInt64BE(BigInt(length), 2);
		}
		head.writeUInt8(0x80 | opcode, 0);
		this.#socket.write(head);
		this.#socket.write(payload);
	}

	/** The first `count` bytes received and not read yet, which stay unread. */
	#peek(count: number): Buffer {
		const first = this.#chunks[0];
		if (first !== undefined && first.length >= count) return first.subarray(0, count);
		return Buffer.concat(this.#chunks, count);
	}

	/** Reads the first `count` bytes received, into a buffer of their own. */
	#take(count: number): Buffer {
		const taken = Buffer.allocUnsafe(count);
		let filled = 0;
		while (filled < count) {
			const chunk = this.#chunks[0];
			if (chunk === undefined) break;
			const part = Math.min(chunk.length, count - filled);
			chunk.copy(taken, filled, 0, part);
			filled += part;
			if (part === chunk.length) this.#chunks.shift();
			else this.#chunks[0] = chunk.subarray(part);
		}
		this.#buffered -= count;
		return taken;
	}
}
