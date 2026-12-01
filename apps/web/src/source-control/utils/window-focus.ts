/** Whether the window shows and has the keys, as VS Code's `window.state.focused` tells. */
export function isWindowFocused(): boolean {
	return document.visibilityState === 'visible' && document.hasFocus();
}

/** Calls `listener` whenever the window may have gained or lost focus, until the returned call. */
export function followWindowFocus(listener: () => void): () => void {
	window.addEventListener('focus', listener);
	window.addEventListener('blur', listener);
	document.addEventListener('visibilitychange', listener);
	return () => {
		window.removeEventListener('focus', listener);
		window.removeEventListener('blur', listener);
		document.removeEventListener('visibilitychange', listener);
	};
}
