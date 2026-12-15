import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

/** What a copy button says: nothing yet, or for a moment how the last copy went. */
export type CopyState = 'copied' | 'failed' | 'idle';

/** How long a copy button says how its copy went. */
const FEEDBACK_MILLISECONDS = 2000;

/** Copies text to the clipboard and says for a moment whether it was copied. */
export function useCopyFeedback(): {
	readonly state: CopyState;
	readonly copy: (text: string) => void;
} {
	const [state, setState] = useState<CopyState>('idle');
	useEffect(() => {
		if (state === 'idle') return undefined;
		const timer = setTimeout(() => setState('idle'), FEEDBACK_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [state]);
	const copy = useMemoizedFn((text: string) => {
		void navigator.clipboard.writeText(text).then(
			() => setState('copied'),
			() => setState('failed'),
		);
	});
	return { copy, state };
}
