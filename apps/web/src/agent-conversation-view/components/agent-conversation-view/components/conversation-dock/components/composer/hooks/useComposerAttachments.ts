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
} from '../../../../../../../agent-conversation-view-ports';
import type { ComposerAttachmentItem } from '../types/composer-parts';

/** What the files for the next message come to once the person sends. */
type TakenAttachments =
	| { readonly kind: 'failed' }
	| { readonly kind: 'ready'; readonly attachments: readonly ConversationAttachment[] }
	| { readonly kind: 'reading' };

interface ComposerAttachments {
	readonly items: readonly ComposerAttachmentItem[];
	/** Whether a message waits for its files to be read, to go once they are. */
	readonly waiting: boolean;
	/** Adds what the person pasted or dropped, or says why a file was not added. */
	readonly add: (files: readonly File[]) => void;
	readonly remove: (key: string) => void;
	readonly retry: (key: string) => void;
	/** What the next message takes, once every file is read. */
	readonly taken: () => TakenAttachments;
	/** Runs `send` once no file is being read; a file that could not be read cancels it. */
	readonly whenRead: (send: () => void) => void;
	/** Takes the files of a message back, before the ones the box holds. */
	readonly restore: (attachments: readonly ConversationAttachment[]) => void;
	readonly clear: () => void;
}

const messages = agentConversationComposerMessages;

/**
 * The files of the next message, which reads that finish change outside a render: each read that
 * ends may let a message that waits for it go.
 */
class AttachmentTray {
	readonly #listeners = new Set<() => void>();
	#items: readonly ComposerAttachmentItem[] = [];
	#waiting: (() => void) | null = null;
	#serial = 0;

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

	set(items: readonly ComposerAttachmentItem[]): void {
		this.#items = items;
		if (this.#waiting !== null && !items.some(({ state }) => state === 'reading')) {
			const send = this.#waiting;
			this.#waiting = null;
			if (!items.some(({ state }) => state === 'failed')) send();
		}
		for (const listener of this.#listeners) listener();
	}

	change(
		key: string,
		change: (item: ComposerAttachmentItem) => ComposerAttachmentItem | null,
	): void {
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
		for (const listener of this.#listeners) listener();
	}

	/** Forgets the message that waits, as for a box that goes. */
	drop(): void {
		this.#waiting = null;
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

/**
 * The files the person pasted or dropped for their next message. Each is read through the Agent's
 * source, which tells how far it got; one the Agent does not take, or that is too large for it, does
 * not join, and the note above the box says why, naming the Agent `agent`. A message sent while a
 * file is read waits for it.
 */
export function useComposerAttachments(
	attach: ConversationActions['attach'] | undefined,
	capabilities: ConversationCapabilities,
	note: (text: string) => void,
	agent: string,
): ComposerAttachments {
	const intl = useOrchbeeIntl();
	const [tray] = useState(() => new AttachmentTray());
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
	const add = useMemoizedFn((files: readonly File[]) => {
		const added: { readonly key: string; readonly file: File }[] = [];
		for (const file of files) {
			const reason = refusal(intl, file, capabilities, attach !== undefined, agent);
			if (reason === null) added.push({ file, key: tray.key() });
			else note(reason);
		}
		if (added.length === 0) return;
		tray.set([
			...tray.items(),
			...added.map(
				({ file, key }): ComposerAttachmentItem => ({
					file,
					key,
					kind: file.type.startsWith('image/') ? 'image' : 'file',
					name: file.name,
					share: 0,
					state: 'reading',
				}),
			),
		]);
		for (const { file, key } of added) read(key, file);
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
			if (item.state === 'ready') attachments.push(item.attachment);
		}
		return { attachments, kind: 'ready' };
	});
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
				state: 'ready',
			}),
		);
		tray.set([...restored, ...tray.items()]);
	});
	const clear = useMemoizedFn(() => {
		tray.drop();
		tray.set([]);
	});
	return { add, clear, items, remove, restore, retry, taken, waiting, whenRead };
}
