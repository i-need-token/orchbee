import {
	DESKTOP_HELD_EDITS_MAXIMUM_LENGTH,
	DesktopFileHostMainMessageSchema,
	DesktopFileHostRendererMessageSchema,
	type DesktopFileHostRendererMessage,
} from '@orchbee/desktop-client-protocol';
import { z } from 'zod';

import type {
	DesktopFileHostPort,
	DesktopHeldEdit,
	DesktopHeldEdits,
	DesktopHeldElsewhere,
	DesktopLeaving,
	DesktopLocalFileHost,
	DesktopQuitGuard,
} from '../../file-session';
import type { DesktopSystem } from '../session-unavailable';
import { DesktopFileDownloadClient } from './DesktopFileDownloadClient';

/** What one document leaves the next, as `encodeEdits` writes it. */
const HeldEditsSchema = z.array(
	z.strictObject({
		edit: z.unknown(),
		machine: z.string().min(1).nullable(),
		name: z.string(),
		workspaceId: z.string().min(1),
		workspaceName: z.string(),
	}),
);

/** Unsaved edits of one machine's Session, null for this computer's: Workspace ids repeat between them. */
interface MachineHeldEdit extends DesktopHeldEdit {
	readonly machine: string | null;
}

/**
 * The page's end of the file-host port, where the File Bar asks Desktop for what only it does: a
 * Workbench of this computer's Session reaches this computer's file manager through it, and one of
 * another machine's Session downloads to this computer. Either answers Desktop's question about a
 * quit through it, and leaves its unsaved edits to the File Bar that shows its machine next, as after
 * a reload, which shows this computer first. The page asks the same question before it leaves the
 * Session it shows, and before a reload that cannot keep the edits.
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
	#ask: ((leaving: DesktopLeaving) => Promise<boolean>) | null = null;
	/** How many questions about unsaved edits show. */
	#asking = 0;
	#disposed = false;
	readonly #downloads = new DesktopFileDownloadClient((message) => this.#post(message));
	/** Edits that wait for a File Bar of their machine. */
	#edits: readonly MachineHeldEdit[] = [];
	readonly #editsListeners = new Set<() => void>();
	readonly #focusWindow = (): void => {
		this.#post({ type: 'desktop-file-host-focus-requested' });
	};
	#heldBack = false;
	readonly #heldBackListeners = new Set<() => void>();
	/** What reads the edits each File Bar shows. */
	readonly #holders = new Set<() => readonly MachineHeldEdit[]>();
	#lastSaveAsId = 0;
	/** The edits that wait, which the person chose not to save. */
	readonly #letGo = new WeakSet<MachineHeldEdit>();
	readonly #local: DesktopLocalFileHost;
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

	/** What a Workbench of this computer's Session, null, or of a saved machine's, may ask for. */
	portFor(machine: string | null): DesktopFileHostPort {
		return {
			downloads: machine === null ? null : this.#downloads,
			edits: this.#editsOf(machine),
			focusWindow: this.#focusWindow,
			local: machine === null ? this.#local : null,
			quit: this.#quit,
		};
	}

	/**
	 * Asks the File Bar about the unsaved work that what the window leaves would end, and answers whether
	 * that may go ahead. Without a File Bar to ask, nothing here holds it; a question that fails keeps the
	 * work.
	 */
	async askToLeave(leaving: DesktopLeaving): Promise<boolean> {
		const ask = this.#ask;
		if (ask === null) return true;
		this.#asking += 1;
		try {
			return await ask(leaving);
		} catch {
			return false;
		} finally {
			this.#asking -= 1;
		}
	}

	/** Settles whether the page may reload, asking first about edits it could not keep over it. */
	askToReload(): Promise<boolean> {
		return this.#keepsEdits() ? Promise.resolve(true) : this.askToLeave('window');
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
		this.#downloads.dispose();
	}

	/** The unsaved edits of one machine's Session, which no other machine's File Bar ever shows. */
	#editsOf(machine: string | null): DesktopHeldEdits {
		return {
			drop: (other) => this.#setEdits(this.#edits.filter((held) => held.machine !== other)),
			elsewhere: () => {
				const machines = new Map<string | null, MachineHeldEdit[]>();
				for (const held of this.#edits) {
					if (held.machine === machine) continue;
					const edits = machines.get(held.machine);
					if (edits === undefined) machines.set(held.machine, [held]);
					else edits.push(held);
				}
				return [...machines].map(
					([other, edits]): DesktopHeldElsewhere => ({
						edits,
						machine: other,
					}),
				);
			},
			hold: (read) => {
				const reader = (): readonly MachineHeldEdit[] =>
					read().map((held) => ({ ...held, machine }));
				this.#holders.add(reader);
				return () => {
					if (this.#holders.delete(reader)) this.#keep(reader());
				};
			},
			letGoElsewhere: () => {
				for (const held of this.#edits) {
					if (held.machine !== machine) this.#letGo.add(held);
				}
			},
			subscribe: (listener) => {
				this.#editsListeners.add(listener);
				return () => this.#editsListeners.delete(listener);
			},
			take: (workspaceId) => {
				const taken = this.#edits.filter(
					(held) => held.machine === machine && held.workspaceId === workspaceId,
				);
				this.#setEdits(this.#edits.filter((held) => !taken.includes(held)));
				return taken.map(({ edit }) => edit);
			},
			waiting: () => {
				const names = new Map<string, string>();
				for (const held of this.#edits) {
					if (held.machine === machine) names.set(held.workspaceId, held.workspaceName);
				}
				return [...names].map(([workspaceId, workspaceName]) => ({ workspaceId, workspaceName }));
			},
		};
	}

	/** Every edit the window's next document would show. */
	#everyEdit(): readonly MachineHeldEdit[] {
		return [
			...this.#edits.filter((held) => !this.#letGo.has(held)),
			...[...this.#holders].flatMap((read) => read()),
		];
	}

	/** Edits a File Bar left, or the window's last document did, wait for the next File Bar. */
	#keep(edits: readonly MachineHeldEdit[]): void {
		this.#setEdits([...this.#edits, ...edits]);
	}

	#setEdits(edits: readonly MachineHeldEdit[]): void {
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
			case 'desktop-file-host-quit-requested': {
				const { quitId } = message;
				void this.askToLeave('window').then((proceed) =>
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
		}
	}

	#setHeldBack(heldBack: boolean): void {
		if (heldBack === this.#heldBack) return;
		this.#heldBack = heldBack;
		for (const listener of this.#heldBackListeners) listener();
	}
}

/** Edits as one document leaves them, every one that fits in what Main keeps; null without any. */
function encodeEdits(edits: readonly MachineHeldEdit[]): string | null {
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
function decodeEdits(edits: string): readonly MachineHeldEdit[] {
	let value: unknown;
	try {
		value = JSON.parse(edits);
	} catch {
		return [];
	}
	const parsed = HeldEditsSchema.safeParse(value);
	return parsed.success ? parsed.data : [];
}
