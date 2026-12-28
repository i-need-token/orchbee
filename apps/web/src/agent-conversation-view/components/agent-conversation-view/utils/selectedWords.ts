import { filePlaces, withoutDirectionControls } from '../../../../agent-conversation-policy';

/** The lines of a change to the file its attribute names. */
const LINES_OF = '[data-lines-of]';

/** From how much room before or after a block on it stands apart as a paragraph does, in px. */
const PARAGRAPH_ROOM = 8;

/** What stands before a line of a change where some of the lines are gone. */
const SIGNS: ReadonlyMap<string, string> = new Map([
	['added', '+ '],
	['context', '  '],
	['removed', '- '],
]);

/** A text put together as it shows: what parts two pieces of it is written only as the next comes. */
class ShownText {
	/** The ends of lines before what comes next. */
	#ends = 0;
	/** The white space before what comes next in its line. */
	#space = '';
	#text = '';

	get text(): string {
		return this.#text;
	}

	/** Has what comes next start a line, after so many ends of lines at least. */
	startLine(ends: number): void {
		this.#ends = Math.max(this.#ends, ends);
	}

	/** Has what comes next stand apart in its line. */
	part(space: ' ' | '\t'): void {
		if (this.#space !== '\t') this.#space = space;
	}

	/** Takes a text whose white space shows as it is. */
	kept(text: string): void {
		const words = text.replace(/\n+$/u, '');
		this.#put(words);
		this.#ends += text.length - words.length;
	}

	/** Takes a text that shows any white space as one space. */
	flowing(text: string): void {
		const words = text.replace(/[\t\n\f\r ]+/gu, ' ');
		if (words.startsWith(' ')) this.part(' ');
		this.#put(words.replace(/^ | $/gu, ''));
		if (words.endsWith(' ')) this.part(' ');
	}

	#put(words: string): void {
		if (words === '') return;
		if (this.#text !== '') {
			this.#text += this.#ends > 0 ? '\n'.repeat(this.#ends) : this.#space;
		}
		this.#text += words;
		this.#ends = 0;
		this.#space = '';
	}
}

/** Whether white space that a style gives shows, as between the items of a row. */
function parts(length: string): boolean {
	return Number.parseFloat(length) > 0;
}

/** How many ends of lines part a block from what it stands `room` away from. */
function endsFor(element: Element, room: string): number {
	const apart = Number.parseFloat(room) >= PARAGRAPH_ROOM;
	return apart || element.matches('[data-row-key]') ? 2 : 1;
}

/** The selected part of the text in an element that has some of it. */
function partIn(range: Range, element: Element): string {
	const part = document.createRange();
	part.selectNodeContents(element);
	const { endContainer, endOffset, startContainer, startOffset } = range;
	if (element.contains(startContainer)) part.setStart(startContainer, startOffset);
	if (element.contains(endContainer)) part.setEnd(endContainer, endOffset);
	return part.toString();
}

/** The selected lines of a change, each with its sign where some of them are gone. */
function changedLines(range: Range, change: Element): readonly string[] {
	const lines: { readonly code: string; readonly kind: string }[] = [];
	for (const line of change.querySelectorAll<HTMLElement>('[data-kind]')) {
		const code = line.lastElementChild;
		if (code === null || !range.intersectsNode(code)) continue;
		lines.push({ code: partIn(range, code), kind: line.dataset['kind'] ?? '' });
	}
	while (lines.at(-1)?.code === '') lines.pop();
	while (lines[0]?.code === '') lines.shift();
	const signed = lines.some(({ kind }) => kind === 'removed');
	return lines.map(({ code, kind }) => (signed ? `${SIGNS.get(kind) ?? ''}${code}` : code));
}

/** A file by its name from the workspace, or by its whole path outside it. */
function fileName(path: string, workspace: string | null): string {
	const { base, places } = filePlaces([path], workspace);
	const place = places.get(path);
	if (base !== null || place === undefined) return withoutDirectionControls(path);
	return `${place.directory}${place.name}`;
}

/**
 * The text of a selection as the person sees it, for a message to quote: in the lines and paragraphs
 * it shows in, without what no selection takes, as line numbers and buttons, and without what only a
 * screen reader hears. Lines of a change come under the file's name from the `workspace`, with
 * signs where some of them are gone.
 */
export function selectedWords(range: Range, workspace: string | null): string {
	const shown = new ShownText();
	const addText = (node: Text, { visibility, whiteSpace }: CSSStyleDeclaration): void => {
		if (visibility !== 'visible') return;
		const text = node.data.slice(
			node === range.startContainer ? range.startOffset : 0,
			node === range.endContainer ? range.endOffset : undefined,
		);
		if (whiteSpace === 'normal' || whiteSpace === 'nowrap') shown.flowing(text);
		else shown.kept(text);
	};
	/** `inRow` for an item of a row, which starts no line of its own. */
	const addElement = (element: Element, selectable: boolean, inRow: boolean): void => {
		const style = getComputedStyle(element);
		const { clipPath, display } = style;
		if (display === 'none' || clipPath === 'inset(50%)') return;
		if (element.tagName === 'BR') {
			shown.kept('\n');
			return;
		}
		// Safari knows only its own name of it, and only some browsers have it hold for what is inside.
		const select = style.userSelect || style.webkitUserSelect;
		const takes = select === 'none' ? false : selectable || (select !== '' && select !== 'auto');
		const inline = inRow || display.startsWith('inline') || display === 'contents';
		const cell = display === 'table-cell';
		if (cell) shown.part('\t');
		else if (!inline) shown.startLine(endsFor(element, style.marginBlockStart));
		else if (parts(style.marginInlineStart)) shown.part(' ');
		const path = element.matches(LINES_OF) ? element.getAttribute('data-lines-of') : null;
		const lines = path === null ? [] : changedLines(range, element);
		if (path !== null && lines.length > 0) {
			shown.startLine(2);
			shown.kept([fileName(path, workspace), ...lines].join('\n'));
			shown.startLine(2);
			return;
		}
		const items = display.endsWith('flex') && style.flexDirection.startsWith('row');
		const apart = items && parts(style.columnGap);
		const { length } = shown.text;
		for (const child of element.childNodes) {
			if (!range.intersectsNode(child)) continue;
			if (apart && shown.text.length > length) shown.part(' ');
			if (child instanceof Element) addElement(child, takes, items);
			else if (takes && child instanceof Text) addText(child, style);
		}
		if (cell) return;
		if (!inline) shown.startLine(endsFor(element, style.marginBlockEnd));
		else if (parts(style.marginInlineEnd)) shown.part(' ');
	};
	const { commonAncestorContainer: shared } = range;
	const around = shared instanceof Element ? shared : shared.parentElement;
	if (around !== null) addElement(around.closest(LINES_OF) ?? around, true, false);
	return shown.text;
}
