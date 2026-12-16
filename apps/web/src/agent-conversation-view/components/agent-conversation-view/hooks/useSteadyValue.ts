import { useEffect, useRef, useState } from 'react';

/** How long a state that changes shows at least, in milliseconds, so that it can be read. */
const STEADY_MS = 150;

/**
 * A value that changes no faster than it can be read: each value shows for a moment at least, and
 * of the values that came meanwhile only the latest shows next. `key` tells values that show the
 * same apart from those that do not.
 */
export function useSteadyValue<Value>(value: Value, key: string): Value {
	const [shown, setShown] = useState({ key, value });
	const shownAt = useRef(0);
	useEffect(() => {
		if (key === shown.key) return undefined;
		const wait = shownAt.current + STEADY_MS - performance.now();
		if (wait <= 0) {
			shownAt.current = performance.now();
			setShown({ key, value });
			return undefined;
		}
		const timer = setTimeout(() => {
			shownAt.current = performance.now();
			setShown({ key, value });
		}, wait);
		return () => clearTimeout(timer);
	}, [key, shown.key, value]);
	return key === shown.key ? value : shown.value;
}
