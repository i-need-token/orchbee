import { useImperativeHandle, useRef, useState, type RefObject } from 'react';

/** What the root of a popup lets the code around it do with the popup. */
interface PopupActions {
	readonly close: () => void;
	readonly unmount: () => void;
}

/** Takes a popup root's actions for `close` beside `actionsRef`, which its consumer may pass. */
export function usePopupActions(actionsRef: RefObject<PopupActions | null> | undefined): {
	readonly actions: RefObject<PopupActions | null>;
	readonly close: () => void;
} {
	const actions = useRef<PopupActions>(null);
	useImperativeHandle(actionsRef, () => ({
		close: () => actions.current?.close(),
		unmount: () => actions.current?.unmount(),
	}));
	const [close] = useState(() => () => actions.current?.close());
	return { actions, close };
}
