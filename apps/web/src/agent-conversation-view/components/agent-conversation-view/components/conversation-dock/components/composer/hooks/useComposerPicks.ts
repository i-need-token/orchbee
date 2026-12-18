import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState } from 'react';

import type { ConversationPickedFile } from '../../../../../../../agent-conversation-view-ports';
import type { ComposerPicked } from '../types/composer-parts';

/** Shared, so that the box sees no change while nothing is picked. */
const NO_PICKED: readonly ComposerPicked[] = [];

interface ComposerPicks {
	/** The files picked for the next message, in the order they were picked. */
	readonly items: readonly ComposerPicked[];
	/** Shows the system's dialog for opening files, for the person to pick more. */
	readonly pick: () => void;
	readonly remove: (key: number) => void;
	readonly clear: () => void;
}

/**
 * The files the person picked on the Agent's computer for the next message, which names each by its
 * path: each file once, however often it is picked, until the person takes it out or the message
 * goes. `changed` hears each change, as the draft does, and `picked` that the dialog added files,
 * for the person to go on writing.
 */
export function useComposerPicks(
	pickFiles: (() => Promise<readonly ConversationPickedFile[] | null>) | undefined,
	changed: (items: readonly ComposerPicked[]) => void,
	picked: () => void,
): ComposerPicks {
	const [items, setItems] = useState(NO_PICKED);
	const serial = useRef(0);
	const change = useMemoizedFn((next: readonly ComposerPicked[]) => {
		setItems(next);
		changed(next);
	});
	const add = useMemoizedFn((files: readonly ConversationPickedFile[]) => {
		const known = new Set(items.map(({ path }) => path));
		const added: ComposerPicked[] = [];
		for (const { image, name, path } of files) {
			if (known.has(path)) continue;
			known.add(path);
			serial.current += 1;
			added.push({ image, key: serial.current, name, path });
		}
		if (added.length > 0) change([...items, ...added]);
		picked();
	});
	const pick = useMemoizedFn(() => {
		pickFiles?.()
			.then((files) => {
				if (files !== null && files.length > 0) add(files);
			})
			// A dialog that did not show picked nothing, as one the person cancelled did.
			.catch(() => undefined);
	});
	const remove = useMemoizedFn((key: number) => change(items.filter((item) => item.key !== key)));
	const clear = useMemoizedFn(() => {
		if (items.length > 0) setItems(NO_PICKED);
	});
	return { clear, items, pick, remove };
}
