import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationComposerMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';

import type {
	ConversationAttachment,
	ConversationCapabilities,
} from '../../../../../../../../agent-conversation-model';
import type {
	ConversationActions,
	ConversationAttachResult,
	ConversationPickedFile,
} from '../../../../../../../agent-conversation-view-ports';
import { fileName } from '../../../../../utils/conversation-format';
import { isPicture } from '../../../../../utils/message-files';
import type { ComposerAttachmentItem, FilePlaces } from '../types/composer-parts';

/** What the files for the next message come to once the person sends. */
type TakenAttachments =
	| { readonly kind: 'failed' }
	| {
			readonly kind: 'ready';
			/** Those that go with the message, rather than by a path it names. */
			readonly attachments: readonly ConversationAttachment[];
	  }
	| { readonly kind: 'reading' };

interface ComposerAttachments {
	readonly items: readonly ComposerAttachmentItem[];
	/** Whether a message waits for its files to be read, to go once they are. */
	readonly waiting: boolean;
	/**
	 * Adds what the person pasted or dropped, or says why a file was not added; `places` tells where
	 * they are on the Agent's computer, which reads one that is there as it is.
	 */
	readonly add: (files: readonly File[], places?: FilePlaces) => void;
	/** Adds files the person picked on the Agent's computer, each once. */
	readonly addPicked: (files: readonly ConversationPickedFile[]) => void;
	readonly remove: (key: string) => void;
	readonly retry: (key: string) => void;
	/** What the next message takes, once every file is read. */
	readonly taken: () => TakenAttachments;
	/** The paths by which the next message names the files that are on the Agent's computer, in order. */
	readonly paths: () => readonly string[];
	/** Runs `send` once no file is being read; a file that could not be read cancels it. */
	readonly whenRead: (send: () => void) => void;
	/** Takes the files of a message back, before the ones the box holds. */
	readonly restore: (attachments: readonly ConversationAttachment[]) => void;
	/** Takes back the files a message named by these paths, before the ones the box holds. */
	readonly restorePaths: (paths: readonly string[]) => void;
	readonly clear: () => void;
}

interface ComposerAttachmentsOptions {
	/** Names the Agent in what a note says. */
	readonly agent: string;
	readonly attach: ConversationActions['attach'] | undefined;
	readonly capabilities: ConversationCapabilities;
	/** Hears that the paths by which the next message names files changed, as the draft does. */
	readonly changed: () => void;
	readonly note: (text: string) => void;
}

const messages = agentConversationComposerMessages;

/** The paths by which a message names those of `items` that are on the Agent's computer. */
function pathsOf(items: readonly ComposerAttachmentItem[]): readonly string[] {
	return items.flatMap((item) =>
		item.state === 'ready' && item.attachment.path !== null ? [item.attachment.path] : [],
	);
}

/**
 * The files of the next message, which reads that finish change outside a render: each read that
 * ends may let a message that waits for it go.
 */
class AttachmentTray {
	readonly #changed: () => void;
	readonly #listeners = new Set<() => void>();
	#items: readonly ComposerAttachmentItem[] = [];
	/** What each file named by a path was added as, for one that comes back to show as it did. */
	readonly #known = new Map<string, ComposerAttachmentItem>();
	#waiting: (() => void) | null = null;
	#serial = 0;

	constructor(changed: () => void) {
		this.#changed = changed;
	}

	readonly items = (): readonly ComposerAttachmentItem[] => this.#items;
	readonly waiting = (): boolean => this.#waiting !== null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	key(): string {
		this.#serial += 1;
		return `attachment-${String(this.#serial)}`;
	}

	known(path: string): ComposerAttachmentItem | undefined {
		return this.#known.get(path);
	}

	set(items: readonly ComposerAttachmentItem[]): void {
		const before = pathsOf(this.#items);
		this.#items = items;
		for (const item of items) {
			if (item.state === 'ready' && item.attachment.path !== null) {
				this.#known.set(item.attachment.path, item);
			}
		}
		const after = pathsOf(items);
		if (after.length !== before.length || after.some((path, index) => path !== before[index])) {
			// The draft hears it before a message that waits goes, which ends the draft.
			this.#changed();
		}
		if (this.#waiting !== null && !items.some(({ state }) => state === 'reading')) {
			const send = this.#waiting;
			this.#waiting = null;
			if (!items.some(({ state }) => state === 'failed')) send();
		}
		this.#tell();
	}

	change(
		key: string,
		change: (item: ComposerAttachmentItem) => ComposerAttachmentItem | null,
	): void {
		if (!this.#items.some((item) => item.key === key)) return;
		this.set(
			this.#items.flatMap((item) => {
				if (item.key !== key) return [item];
				const next = change(item);
				return next === null ? [] : [next];
			}),
		);
	}

	wait(send: () => void): void {
		this.#waiting = send;
		this.#tell();
	}

	/** Forgets the message that waits, as for a box that goes. */
	drop(): void {
		this.#waiting = null;
	}

	/** Empties it for a message that goes, whose draft goes with it. */
	clear(): void {
		this.drop();
		this.#items = [];
		this.#tell();
	}

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}

/** A size as a person reads it, in the largest unit that keeps it at one or more. */
function formatSize(intl: IntlShape, bytes: number): string {
	const units = [
		['gigabyte', 1024 ** 3],
		['megabyte', 1024 ** 2],
		['kilobyte', 1024],
	] as const;
	for (const [unit, size] of units) {
		if (bytes >= size) {
			return intl.formatNumber(bytes / size, {
				maximumFractionDigits: 1,
				style: 'unit',
				unit,
				unitDisplay: 'short',
			});
		}
	}
	return intl.formatNumber(bytes, { style: 'unit', unit: 'byte', unitDisplay: 'short' });
}

/**
 * Why the Agent, named `agent`, cannot take `file`, as the note above the box says; null where it
 * may.
 */
function refusal(
	intl: IntlShape,
	file: File,
	capabilities: ConversationCapabilities,
	canAttach: boolean,
	agent: string,
): string | null {
	const image = file.type.startsWith('image/');
	if (image && (!canAttach || !capabilities.attachesImages)) {
		return intl.formatMessage(messages.attachmentNoImages, { agent, name: file.name });
	}
	if (!image && (!canAttach || !capabilities.attachesFiles)) {
		return intl.formatMessage(messages.attachmentNoFiles, { agent, name: file.name });
	}
	const limit = capabilities.attachmentBytes;
	if (limit !== null && file.size > limit) {
		return intl.formatMessage(messages.attachmentTooLarge, {
			agent,
			limit: formatSize(intl, limit),
			name: file.name,
			size: formatSize(intl, file.size),
		});
	}
	return null;
}

/** What a read that ended makes of the file it read, or null for a file the Agent does not take. */
function afterRead(
	item: ComposerAttachmentItem,
	file: File,
	result: ConversationAttachResult,
): ComposerAttachmentItem | null {
	if (item.state !== 'reading') return item;
	switch (result.kind) {
		case 'done':
			return { ...item, attachment: result.attachment, state: 'ready' };
		case 'failed':
			return { ...item, file, reason: result.reason, state: 'failed' };
		case 'refused':
			return null;
	}
}

/** A file on the Agent's computer, which the next message names by `path`. */
function namedFile(key: string, path: string, name: string, bytes: number | null) {
	const kind = isPicture(path) ? 'image' : 'file';
	return {
		attachment: { bytes, id: path, kind, name, path },
		file: null,
		key,
		kind,
		name,
		picture: null,
		state: 'ready',
	} as const satisfies ComposerAttachmentItem;
}

/**
 * The files of the next message, however the person added them: picked on the Agent's computer,
 * which the message names by their paths; pasted or dropped, which it names the same way where they
 * are on that computer already; or read through the Agent's source, which tells how far it got. One
 * the Agent does not take, or that is too large for it, does not join, and the note above the box
 * says why. A message sent while a file is read waits for it.
 */
export function useComposerAttachments({
	agent,
	attach,
	capabilities,
	changed,
	note,
}: ComposerAttachmentsOptions): ComposerAttachments {
	const intl = useOrchbeeIntl();
	const pathsChanged = useMemoizedFn(() => changed());
	const [tray] = useState(() => new AttachmentTray(pathsChanged));
	const items = useSyncExternalStore(tray.subscribe, tray.items);
	const waiting = useSyncExternalStore(tray.subscribe, tray.waiting);
	// A message that waits for its files does not outlive the box.
	useEffect(() => () => tray.drop(), [tray]);
	const read = (key: string, file: File): void => {
		if (attach === undefined) return;
		const said = (result: ConversationAttachResult): void => {
			tray.change(key, (item) => afterRead(item, file, result));
			if (result.kind !== 'refused') return;
			note(
				result.reason === null
					? intl.formatMessage(messages.attachmentRefused, { agent, name: file.name })
					: intl.formatMessage(messages.attachmentRefusedReason, {
							name: file.name,
							reason: result.reason,
						}),
			);
		};
		attach(file, (share) =>
			tray.change(key, (item) => (item.state === 'reading' ? { ...item, share } : item)),
		)
			.then(said)
			.catch(() => said({ kind: 'failed', reason: null }));
	};
	/** Whether the next message names the file at `path` already. */
	const holds = (path: string): boolean => pathsOf(tray.items()).includes(path);
	/** Reads a file that is not on the Agent's computer, or says why the Agent does not take it. */
	const admit = useMemoizedFn((key: string, file: File): void => {
		const reason = refusal(intl, file, capabilities, attach !== undefined, agent);
		if (reason === null) {
			read(key, file);
			return;
		}
		tray.change(key, () => null);
		note(reason);
	});
	const add = useMemoizedFn((files: readonly File[], places?: FilePlaces) => {
		const added = files.map((file) => ({ file, key: tray.key() }));
		tray.set([
			...tray.items(),
			...added.map(
				({ file, key }): ComposerAttachmentItem => ({
					file,
					key,
					kind: file.type.startsWith('image/') ? 'image' : 'file',
					name: file.name,
					picture: null,
					share: 0,
					state: 'reading',
				}),
			),
		]);
		const placed = (where: Awaited<FilePlaces>): void => {
			for (const [index, { file, key }] of added.entries()) {
				const path = where?.[index] ?? null;
				if (path === null) admit(key, file);
				else if (holds(path)) tray.change(key, () => null);
				else {
					tray.change(key, () => ({ ...namedFile(key, path, file.name, file.size), file }));
				}
			}
		};
		if (places === undefined) placed(null);
		else places.then(placed, () => placed(null));
	});
	const addPicked = useMemoizedFn((files: readonly ConversationPickedFile[]) => {
		const added = new Map<string, ComposerAttachmentItem>();
		for (const { image, name, path } of files) {
			if (holds(path) || added.has(path)) continue;
			added.set(path, { ...namedFile(tray.key(), path, name, null), picture: image });
		}
		if (added.size > 0) tray.set([...tray.items(), ...added.values()]);
	});
	const remove = useMemoizedFn((key: string) => tray.change(key, () => null));
	const retry = useMemoizedFn((key: string) => {
		const item = tray.items().find((candidate) => candidate.key === key);
		if (item?.state !== 'failed') return;
		tray.change(key, () => ({ ...item, share: 0, state: 'reading' }));
		read(key, item.file);
	});
	const taken = useMemoizedFn((): TakenAttachments => {
		const current = tray.items();
		if (current.some(({ state }) => state === 'failed')) return { kind: 'failed' };
		const attachments: ConversationAttachment[] = [];
		for (const item of current) {
			if (item.state === 'reading') return { kind: 'reading' };
			if (item.state === 'ready' && item.attachment.path === null) {
				attachments.push(item.attachment);
			}
		}
		return { attachments, kind: 'ready' };
	});
	const paths = useMemoizedFn(() => pathsOf(tray.items()));
	const whenRead = useMemoizedFn((send: () => void) => tray.wait(send));
	const restore = useMemoizedFn((attachments: readonly ConversationAttachment[]) => {
		if (attachments.length === 0) return;
		const restored = attachments.map(
			(attachment): ComposerAttachmentItem => ({
				attachment,
				file: null,
				key: tray.key(),
				kind: attachment.kind,
				name: attachment.name,
				picture: null,
				state: 'ready',
			}),
		);
		tray.set([...restored, ...tray.items()]);
	});
	const restorePaths = useMemoizedFn((back: readonly string[]) => {
		const restored = [...new Set(back)]
			.filter((path) => !holds(path))
			.map((path): ComposerAttachmentItem => {
				const known = tray.known(path);
				const key = tray.key();
				return known === undefined ? namedFile(key, path, fileName(path), null) : { ...known, key };
			});
		if (restored.length > 0) tray.set([...restored, ...tray.items()]);
	});
	const clear = useMemoizedFn(() => tray.clear());
	return {
		add,
		addPicked,
		clear,
		items,
		paths,
		remove,
		restore,
		restorePaths,
		retry,
		taken,
		waiting,
		whenRead,
	};
}
