import * as React from 'react';

/**
 * Whether files from outside Orchbee are dragged over the window, starting where the window first hears
 * of it. A frame would take such a drag from the page around it.
 */
export function useSystemFileDragged(): boolean {
	const [dragged, setDragged] = React.useState(false);
	React.useEffect(() => {
		const enter = (event: DragEvent): void => {
			if (event.dataTransfer?.types.includes('Files') === true) setDragged(true);
		};
		const leave = (event: DragEvent): void => {
			if (event.relatedTarget === null) setDragged(false);
		};
		const end = (): void => setDragged(false);
		document.addEventListener('dragenter', enter, true);
		document.addEventListener('dragleave', leave, true);
		document.addEventListener('drop', end, true);
		return () => {
			document.removeEventListener('dragenter', enter, true);
			document.removeEventListener('dragleave', leave, true);
			document.removeEventListener('drop', end, true);
		};
	}, []);
	return dragged;
}
