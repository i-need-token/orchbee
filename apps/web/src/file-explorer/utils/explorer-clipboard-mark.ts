/** The clipboard format of the Explorer's mark. */
const MARK_FORMAT = 'application/vnd.orchbee.explorer-files';

/**
 * Puts a new mark on the system clipboard in place of what it held, as VS Code's Explorer puts its
 * list of files there, so that a paste tells whether anything else was copied since. Returns the
 * mark; null when the browser put none there.
 */
export function markClipboard(ownerDocument: Document): string | null {
	const mark = crypto.randomUUID();
	let marked = false;
	const onCopy = (event: ClipboardEvent): void => {
		event.preventDefault();
		event.stopImmediatePropagation();
		event.clipboardData?.setData(MARK_FORMAT, mark);
		marked = event.clipboardData !== null;
	};
	ownerDocument.addEventListener('copy', onCopy, { capture: true });
	try {
		return ownerDocument.execCommand('copy') && marked ? mark : null;
	} finally {
		ownerDocument.removeEventListener('copy', onCopy, { capture: true });
	}
}

/**
 * Whether a paste brings what the Explorer last marked the clipboard with. Where it could not mark
 * it, a paste without files does.
 */
export function bringsMark(transfer: DataTransfer, mark: string | null): boolean {
	return mark === null ? transfer.files.length === 0 : transfer.getData(MARK_FORMAT) === mark;
}
