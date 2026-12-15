const ESCAPE = 0x1b;
const BELL = 0x07;
const BACKSPACE = 0x08;
const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;

/** Whether a character is a control a terminal acts on rather than shows: C0 but tab, and C1. */
function isControl(code: number): boolean {
	return (code < 0x20 && code !== TAB) || code === 0x7f || (code >= 0x80 && code <= 0x9f);
}

/** Where the escape sequence that starts at `start` ends: CSI, OSC, a string command, or a short one. */
function escapeEnd(text: string, start: number): number {
	const kind = text.charCodeAt(start + 1);
	// CSI: parameters and intermediates up to a final byte.
	if (kind === 0x5b) {
		let index = start + 2;
		while (index < text.length) {
			const code = text.charCodeAt(index);
			index += 1;
			if (code >= 0x40 && code <= 0x7e) return index;
		}
		return index;
	}
	// OSC, DCS, SOS, PM and APC run to a bell or a string terminator.
	if (kind === 0x5d || kind === 0x50 || kind === 0x58 || kind === 0x5e || kind === 0x5f) {
		for (let index = start + 2; index < text.length; index += 1) {
			const code = text.charCodeAt(index);
			if (code === BELL) return index + 1;
			if (code === ESCAPE && text.charCodeAt(index + 1) === 0x5c) return index + 2;
		}
		return text.length;
	}
	// Intermediates, then one final character.
	let index = start + 1;
	while (index < text.length) {
		const code = text.charCodeAt(index);
		index += 1;
		if (code < 0x20 || code > 0x2f) return index;
	}
	return index;
}

/** A line as it shows once written over: a carriage return goes back to its start, a backspace back one. */
function overwritten(line: string): string {
	const cells: string[] = [];
	let cursor = 0;
	for (const character of line) {
		const code = character.charCodeAt(0);
		if (code === CARRIAGE_RETURN) cursor = 0;
		else if (code === BACKSPACE) cursor = Math.max(0, cursor - 1);
		else {
			cells[cursor] = character;
			cursor += 1;
		}
	}
	return cells.join('');
}

/**
 * Terminal output as it shows once the terminal acted on it, line by line: escape sequences and
 * other controls gone, and a line written over keeping what was written last, as a progress bar
 * leaves only its final state.
 */
export function terminalLines(text: string): string[] {
	const lines: string[] = [];
	let line = '';
	let overwrites = false;
	let index = 0;
	const end = (): void => {
		lines.push(overwrites ? overwritten(line) : line);
		line = '';
		overwrites = false;
	};
	while (index < text.length) {
		const code = text.charCodeAt(index);
		if (code === LINE_FEED) {
			end();
			index += 1;
		} else if (code === CARRIAGE_RETURN && text.charCodeAt(index + 1) === LINE_FEED) {
			end();
			index += 2;
		} else if (code === ESCAPE) {
			index = escapeEnd(text, index);
		} else if (code === CARRIAGE_RETURN || code === BACKSPACE) {
			line += text[index];
			overwrites = true;
			index += 1;
		} else if (isControl(code)) {
			index += 1;
		} else {
			let stop = index + 1;
			while (stop < text.length) {
				const next = text.charCodeAt(stop);
				if (next === ESCAPE || next === LINE_FEED || next === CARRIAGE_RETURN || isControl(next)) {
					break;
				}
				stop += 1;
			}
			line += text.slice(index, stop);
			index = stop;
		}
	}
	if (line !== '' || overwrites) end();
	return lines;
}
