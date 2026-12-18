import {
	DESKTOP_HELD_EDITS_MAXIMUM_LENGTH,
	DesktopFileHostMainMessageSchema,
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostMainMessage,
	type DesktopFileHostRendererMessage,
	type DesktopOpenedFile,
} from '@orchbee/desktop-client-protocol';
import { z } from 'zod';

import type {
	DesktopFileHostPort,
	DesktopFrameKey,
	DesktopHeldEdit,
	DesktopHeldEdits,
	DesktopLeaveQuestion,
	DesktopLocalFileHost,
	DesktopQuitGuard,
} from '../../file-session';
import type { DesktopSystem } from '../session-unavailable';
import { DesktopFileDownloadClient } from './DesktopFileDownloadClient';

/** What one document leaves the next, as `encodeEdits` writes it. */
const HeldEditsSchema = z.array(
	z.strictObject({
		edit: z.unknown(),
		machine: z.string().min(1),
		name: z.string(),
		workspaceId: z.string().min(1),
		workspaceName: z.string(),
	}),
);

/** A question about the File Bar's unsaved work alone. */
const WORK: DesktopLeaveQuestion = Object.freeze({ pages: [], work: true });

/**
 * The page's end of the file-host port, where the File Bar asks Desktop for what only it does: it
 * reaches this computer's file manager through it for the Workspaces that run here, and downloads to
 * this computer the files of those that run on another machine. It answers Desktop's question about
 * a quit through it, which also names the web pages that asked before they were left, and leaves its
 * unsaved edits to the File Bar that shows their Workspace next while its files are on the same
 * machine, as after a reload. The page asks the same question before it leaves the Session, and
 * before a reload that cannot keep the edits.
 */
export class DesktopFileHostClient {
	/** Edits hold a reload back, which the disconnected status says; its functions keep their identity. */
	readonly heldBack = {
		getSnapshot: (): boolean => this.#heldBack,
		subscribe: (listener: () => void): (() => void) => {
			this.#heldBackListeners.add(listener);
			return () => this.#heldBackListeners.delete(listener);
		},
	};
	#ask: ((question: DesktopLeaveQuestion) => Promise<boolean>) | null = null;
	/** How many questions about unsaved edits show. */
	#asking = 0;
	#disposed = false;
	readonly #downloads = new DesktopFileDownloadClient((message) => this.#post(message));
	/** Edits that wait for a File Bar that shows their Workspace on their machine. */
	#edits: readonly DesktopHeldEdit[] = [];
	readonly #editsListeners = new Set<() => void>();
	readonly #focusWindow = (): void => {
		this.#post({ type: 'desktop-file-host-focus-requested' });
	};
	#heldBack = false;
	readonly #heldBackListeners = new Set<() => void>();
	readonly #keepFrameKeys = (keys: readonly DesktopFrameKey[]): void => {
		this.#post({ keys: [...keys], type: 'desktop-file-host-frame-keys-changed' });
	};
	/** What reads the edits each File Bar shows. */
	readonly #holders = new Set<() => readonly DesktopHeldEdit[]>();
	#lastOpenId = 0;
	#lastSaveAsId = 0;
	readonly #local: DesktopLocalFileHost;
	/** The dialogs for opening files asked for and not yet answered, by number. */
	readonly #opening = new Map<number, (files: readonly DesktopOpenedFile[] | null) => void>();
	readonly #port: MessagePort;
	readonly #quit: DesktopQuitGuard;
	/** The Save As dialogs asked for and not yet answered, by number. */
	readonly #savingAs = new Map<number, (path: string | null) => void>();
	#unsaved = false;

	/** `arrivingPaths` takes the paths of the drop or the paste being handled from the preload. */
	constructor(
		port: MessagePort,
		system: DesktopSystem,
		arrivingPaths: () => Promise<readonly string[] | null>,
	) {
		this.#port = port;
		this.#quit = {
			answer: (ask) => {
				this.#ask = ask;
				return () => {
					if (this.#ask === ask) this.#ask = null;
				};
			},
			setUnsaved: (unsaved) => {
				if (unsaved === this.#unsaved) return;
				this.#unsaved = unsaved;
				this.#post({ type: 'desktop-file-host-unsaved-changed', unsaved });
			},
		};
		this.#local = {
			arrivingPaths,
			openFiles: (folder) => this.#openFiles(folder),
			reveal: (path) => this.#post({ path, type: 'desktop-file-host-reveal-requested' }),
			saveAs: (defaultPath) => this.#saveAs(defaultPath),
			system,
		};
		port.addEventListener('message', ({ data }) => this.#receive(data));
		port.start();
	}

	/** Whether the File Bar holds unsaved work, as it last said. */
	get unsaved(): boolean {
		return this.#unsaved;
	}

	/** What the window's Workbench may ask for. */
	get port(): DesktopFileHostPort {
		return {
			downloads: this.#downloads,
			edits: this.#heldEdits,
			focusWindow: this.#focusWindow,
			keepFrameKeys: this.#keepFrameKeys,
			local: this.#local,
			quit: this.#quit,
		};
	}

	/**
	 * Asks the File Bar about the unsaved work that what the window leaves would end, and the web pages
	 * that asked before they were left, and answers whether that may go ahead. Without a File Bar to
	 * ask, nothing here holds it; a question that fails keeps the work.
	 */
	async askToLeave(question: DesktopLeaveQuestion = WORK): Promise<boolean> {
		const ask = this.#ask;
		if (ask === null) return true;
		this.#asking += 1;
		try {
			return await ask(question);
		} catch {
			return false;
		} finally {
			this.#asking -= 1;
		}
	}

	/** Settles whether the page may reload, asking first about edits it could not keep over it. */
	askToReload(): Promise<boolean> {
		return this.#keepsEdits() ? Promise.resolve(true) : this.askToLeave();
	}

	/** Leaves the unsaved edits to the window's next document, as this one ends. */
	leaveEdits(): void {
		const edits = encodeEdits(this.#everyEdit());
		this.#post({ edits, type: 'desktop-file-host-edits-left' });
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#port.close();
		for (const answer of this.#savingAs.values()) answer(null);
		this.#savingAs.clear();
		for (const answer of this.#opening.values()) answer(null);
		this.#opening.clear();
		this.#downloads.dispose();
	}

	/**
	 * The unsaved edits each File Bar holds and those that wait, each with the machine of its file,
	 * which only the File Bar of its Workspace on that machine ever shows.
	 */
	readonly #heldEdits: DesktopHeldEdits = {
		hold: (read) => {
			this.#holders.add(read);
			return () => {
				if (this.#holders.delete(read)) this.#keep(read());
			};
		},
		subscribe: (listener) => {
			this.#editsListeners.add(listener);
			return () => this.#editsListeners.delete(listener);
		},
		take: (workspaceId, machine) => {
			const taken = this.#edits.filter(
				(held) => held.machine === machine && held.workspaceId === workspaceId,
			);
			this.#setEdits(this.#edits.filter((held) => !taken.includes(held)));
			return taken.map(({ edit }) => edit);
		},
		waiting: () => {
			const waiting = new Map<
				string,
				Pick<DesktopHeldEdit, 'machine' | 'workspaceId' | 'workspaceName'>
			>();
			for (const { machine, workspaceId, workspaceName } of this.#edits) {
				waiting.set(`${workspaceId}\u0000${machine}`, { machine, workspaceId, workspaceName });
			}
			return [...waiting.values()];
		},
	};

	/** Every edit the window's next document would show. */
	#everyEdit(): readonly DesktopHeldEdit[] {
		return [...this.#edits, ...[...this.#holders].flatMap((read) => read())];
	}

	/** Edits a File Bar left, or the window's last document did, wait for the next File Bar. */
	#keep(edits: readonly DesktopHeldEdit[]): void {
		this.#setEdits([...this.#edits, ...edits]);
	}

	#setEdits(edits: readonly DesktopHeldEdit[]): void {
		if (edits.length === this.#edits.length) return;
		this.#edits = edits;
		for (const listener of this.#editsListeners) listener();
	}

	/** Whether a reload keeps every unsaved edit. */
	#keepsEdits(): boolean {
		return JSON.stringify(this.#everyEdit()).length <= DESKTOP_HELD_EDITS_MAXIMUM_LENGTH;
	}

	#saveAs(defaultPath: string): Promise<string | null> {
		if (this.#disposed) return Promise.resolve(null);
		this.#lastSaveAsId += 1;
		const saveAsId = this.#lastSaveAsId;
		return new Promise((resolve) => {
			// A path Main would refuse is sent nowhere, so no dialog shows.
			if (this.#post({ defaultPath, saveAsId, type: 'desktop-file-host-save-as-requested' })) {
				this.#savingAs.set(saveAsId, resolve);
			} else {
				resolve(null);
			}
		});
	}

	#openFiles(folder: string | null): Promise<readonly DesktopOpenedFile[] | null> {
		if (this.#disposed) return Promise.resolve(null);
		this.#lastOpenId += 1;
		const openId = this.#lastOpenId;
		return new Promise((resolve) => {
			// A folder Main would refuse is sent nowhere, so no dialog shows.
			const asked = this.#post({
				...(folder === null ? {} : { defaultPath: folder }),
				openId,
				type: 'desktop-file-host-open-requested',
			});
			if (asked) this.#opening.set(openId, resolve);
			else resolve(null);
		});
	}

	/** Sends a message Main accepts; a path Main would refuse names no file of this computer. */
	#post(message: DesktopFileHostRendererMessage): boolean {
		const parsed = DesktopFileHostRendererMessageSchema.safeParse(message);
		if (this.#disposed || !parsed.success) return false;
		this.#port.postMessage(parsed.data);
		return true;
	}

	#receive(data: unknown): void {
		const parsed = DesktopFileHostMainMessageSchema.safeParse(data);
		if (!parsed.success) return;
		const message = parsed.data;
		switch (message.type) {
			case 'desktop-file-host-save-as-answered': {
				const answer = this.#savingAs.get(message.saveAsId);
				this.#savingAs.delete(message.saveAsId);
				answer?.(message.path);
				break;
			}
			case 'desktop-file-host-open-answered': {
				const answer = this.#opening.get(message.openId);
				this.#opening.delete(message.openId);
				answer?.(message.files);
				break;
			}
			case 'desktop-file-host-quit-requested': {
				const { pages = [], quitId } = message;
				void this.askToLeave({ pages, work: true }).then((proceed) =>
					this.#post({ proceed, quitId, type: 'desktop-file-host-quit-answered' }),
				);
				break;
			}
			case 'desktop-file-host-reload-requested': {
				const keeps = this.#keepsEdits();
				this.#setHeldBack(!keeps);
				this.#post({
					// A question that shows keeps its page; Main asks again once it is answered.
					proceed: keeps && this.#asking === 0,
					reloadId: message.reloadId,
					type: 'desktop-file-host-reload-answered',
				});
				break;
			}
			case 'desktop-file-host-edits-returned':
				this.#keep(decodeEdits(message.edits));
				this.#post({ type: 'desktop-file-host-edits-taken' });
				break;
			case 'desktop-file-host-download-answered':
				this.#downloads.answered(message.downloadId, message.chosen);
				break;
			case 'desktop-file-host-download-stepped':
				this.#downloads.stepped(message.stepId, message.failure);
				break;
			case 'desktop-file-host-frame-key-pressed':
				pressFrameKey(message.key);
				break;
		}
	}

	#setHeldBack(heldBack: boolean): void {
		if (heldBack === this.#heldBack) return;
		this.#heldBack = heldBack;
		for (const listener of this.#heldBackListeners) listener();
	}
}

type PressedFrameKey = Extract<
	DesktopFileHostMainMessage,
	{ readonly type: 'desktop-file-host-frame-key-pressed' }
>['key'];

/** Presses a key on the frame that has the keyboard, as the page would hear it from any other element. */
function pressFrameKey({ alt, code, control, meta, name, repeat, shift }: PressedFrameKey): void {
	document.activeElement?.dispatchEvent(
		new KeyboardEvent('keydown', {
			altKey: alt,
			bubbles: true,
			cancelable: true,
			code,
			ctrlKey: control,
			key: name,
			metaKey: meta,
			repeat,
			shiftKey: shift,
		}),
	);
}

/** Edits as one document leaves them, every one that fits in what Main keeps; null without any. */
function encodeEdits(edits: readonly DesktopHeldEdit[]): string | null {
	const entries: string[] = [];
	// The opening bracket; a comma or the closing bracket follows each entry.
	let length = 1;
	for (const edit of edits) {
		const entry = JSON.stringify(edit);
		if (length + entry.length + 1 > DESKTOP_HELD_EDITS_MAXIMUM_LENGTH) continue;
		length += entry.length + 1;
		entries.push(entry);
	}
	return entries.length === 0 ? null : `[${entries.join(',')}]`;
}

/** The edits a document before this one left; none when it left what this one cannot read. */
function decodeEdits(edits: string): readonly DesktopHeldEdit[] {
	let value: unknown;
	try {
		value = JSON.parse(edits);
	} catch {
		return [];
	}
	const parsed = HeldEditsSchema.safeParse(value);
	return parsed.success ? parsed.data : [];
}
