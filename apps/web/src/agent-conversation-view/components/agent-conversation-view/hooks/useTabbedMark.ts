import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type FocusEvent } from 'react';

import { TEXT_FIELD } from '../utils/text-field';

/** What the view's root does as the keys move within it. */
interface TabbedMark {
	readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
	readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
}

/**
 * Marks what the person went to by Tab with `data-tabbed`, for the parts that scroll to wear their
 * ring by. The browser takes anything for reached by the keys from the first one pressed in it, so
 * that Page Down after a click would frame the whole conversation.
 */
export function useTabbedMark(): TabbedMark {
	/** What has the keys, also while another window does. */
	const focused = useRef<EventTarget | null>(null);
	const onBlur = useMemoizedFn(({ target }: FocusEvent<HTMLElement>) => {
		if (document.activeElement === target) return;
		focused.current = null;
		delete target.dataset['tabbed'];
	});
	const onFocus = useMemoizedFn(({ target }: FocusEvent<HTMLElement>) => {
		if (focused.current === target) return;
		focused.current = target;
		// A text field shows that it has the keys however they came to it.
		if (target.matches(TEXT_FIELD) || !target.matches(':focus-visible')) return;
		target.dataset['tabbed'] = '';
	});
	return { onBlur, onFocus };
}
