/** The line that starts a Sankey diagram, which only its front matter, settings and comments precede. */
const HEADER = /^[^\S\n]*sankey(?:-beta)?[^\S\n]*$/mu;
/**
 * What the rows are made of: a comment, a `%%{…}%%` setting, a quoted name or value, a plain one, and
 * what parts them.
 */
const PARTS =
	/^[^\S\n]*%%(?!\{).*|%%\{[\s\S]*?\}%%|"(?<quoted>(?:[^"]|"")*)"|(?<plain>[^",\n\r]+)|[,\n\r]/gmu;
/**
 * A character outside ASCII, and after it what would run into its number: digits, and letters up to a
 * `;`, with which Mermaid would read the number as one of its own `#…;` entities.
 */
const BEYOND_ASCII = /\P{ASCII}(?:\w*;)*\d*/gu;

/**
 * A name in ASCII, each other character as the character reference that Mermaid's labels read, so that
 * Mermaid measures, places and escapes the name as it was written. The reference has no `;`, as HTML
 * allows, because Mermaid takes no `#…;` in a Sankey diagram. The blanks around the name go first, as
 * Mermaid drops them only while they are blanks; a name in ASCII stays as it is.
 */
export function asciiName(name: string): string {
	if (name.search(BEYOND_ASCII) === -1) return name;
	return name
		.trim()
		.replace(BEYOND_ASCII, (run) =>
			Array.from(run, (character) => `&#${String(character.codePointAt(0))}`).join(''),
		);
}

/**
 * A value Mermaid reads as the number it says. Mermaid takes the number at the start and leaves out what
 * follows. That may be a comment or a unit, as in `3200 元` or `3200 €`, but not more of the number, as
 * in `1.2万`, `3200 万元`, `1.2 M€` or `12 000` with a no-break space. So signs may follow, and Chinese,
 * Japanese and Korean but for their digits and number words. Words of other languages may not, since
 * nothing here tells which of them are units.
 */
const VALUE =
	/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?:(?![\p{N}零一二两兩三四五六七八九十拾百佰千仟万萬亿億兆京垓半십백천만억조경반]|[ミビ]リオン|トリリオン|[밀빌]리언|트릴리언)[\s\p{P}\p{S}\p{scx=Han}\p{scx=Hira}\p{scx=Kana}가-힣])*(?:%%[\s\S]*)?$/iu;

/**
 * A Sankey diagram with its rows in ASCII, the only characters Mermaid's Sankey reader takes, where a
 * name such as `推荐` or `Élan` is an error, and so is the unit after a value, as in `3200 元`, which
 * Mermaid leaves out in ASCII. A value that says another number than the one Mermaid would read, such
 * as `３２００` or `1.2万`, stays as it is: an error rather than a wrong drawing.
 */
export function sankeyInAscii(source: string): string {
	const header = HEADER.exec(source);
	if (header === null) return source;
	const start = header.index + header[0].length;
	let column = 0;
	const inAscii = (field: string): string =>
		column < 2 || VALUE.test(field) ? asciiName(field) : field;
	return (
		source.slice(0, start) +
		source.slice(start).replace(PARTS, (part, quoted?: string, plain?: string) => {
			if (part === ',') column += 1;
			else if (part === '\n' || part === '\r') column = 0;
			else if (quoted !== undefined) return `"${inAscii(quoted)}"`;
			else if (plain !== undefined) return inAscii(plain);
			return part;
		})
	);
}
