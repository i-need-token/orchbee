import { createElement, Fragment, type ReactNode } from 'react';

import { markWrittenLine } from './markWrittenLine';

/** What a part of a message renders to, with how many code blocks and tables it holds. */
export interface RenderedMarkdown {
	readonly elements: ReactNode;
	readonly codeBlocks: number;
	readonly tables: number;
}

/** Renders a part of a message, naming its code blocks and tables after those before it. */
export type RenderMarkdownPart = (
	text: string,
	codeBlocksBefore: number,
	tablesBefore: number,
) => RenderedMarkdown;

interface WrittenBlock {
	readonly start: number;
	readonly text: string;
	readonly codeBlocksBefore: number;
	readonly tablesBefore: number;
	readonly rendered: RenderedMarkdown;
	readonly node: ReactNode;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/u;
const LIST_ITEM = /^(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/u;
const TABLE_LINE = /^ {0,3}\|/u;
const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/u;
/** The first line of a code block, or the start of one, before its line is written to the end. */
const FENCE_BEING_WRITTEN = /^ {0,3}(?:`{1,2}|~{1,2}|`{3,}[^`]*|~{3,}.*)$/u;
const FENCE_CHARACTERS = /^ {0,3}[`~]+$/u;

function closes(line: string, fence: string): boolean {
	const marker = FENCE.exec(line)?.[1];
	return marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length;
}

/**
 * Where the blocks of `text` after `from`, itself the start of one, start: at a written line after a
 * blank one, outside a code block, that starts a block of its own rather than going on with a list or
 * an indented part. Each block reads the same apart from the others as with them.
 */
function blockStarts(text: string, from: number): number[] {
	const starts: number[] = [];
	let fence: string | null = null;
	let previousBlank = false;
	let lineStart = from;
	let lineEnd = text.indexOf('\n', lineStart);
	while (lineEnd >= 0) {
		const line = text.slice(lineStart, lineEnd);
		if (fence !== null) {
			if (closes(line, fence)) fence = null;
		} else {
			const blank = line.trim() === '';
			if (previousBlank && !blank && !/^\s/u.test(line) && !LIST_ITEM.test(line)) {
				starts.push(lineStart);
			}
			fence = FENCE.exec(line)?.[1] ?? null;
		}
		previousBlank = fence === null && line.trim() === '';
		lineStart = lineEnd + 1;
		lineEnd = text.indexOf('\n', lineStart);
	}
	return starts;
}

/**
 * What of the last block of a message still being written shows: all of it, except a table's lines
 * until its header row and the row under it are written, and the line that opens or closes a code
 * block until it is written to its end. A code block that is not closed yet shows as code, and what
 * the last line has not closed yet as it will once it is.
 */
function shownWhileWriting(block: string): string {
	let fence: string | null = null;
	let tableStart: number | null = null;
	let tableLines = 0;
	let delimited = false;
	let lineStart = 0;
	for (;;) {
		const found = block.indexOf('\n', lineStart);
		const written = found >= 0;
		const line = block.slice(lineStart, written ? found : block.length);
		if (!written && line === '') break;
		if (fence !== null) {
			if (!written && FENCE_CHARACTERS.test(line)) return block.slice(0, lineStart);
			if (written && closes(line, fence)) fence = null;
		} else if (!written && FENCE_BEING_WRITTEN.test(line)) {
			return block.slice(0, lineStart);
		} else if (written && FENCE.test(line)) {
			fence = FENCE.exec(line)?.[1] ?? null;
			tableStart = null;
		} else if (TABLE_LINE.test(line)) {
			if (tableStart === null) {
				tableStart = lineStart;
				tableLines = 0;
				delimited = false;
			}
			if (written) {
				tableLines += 1;
				if (tableLines === 2) delimited = TABLE_DELIMITER.test(line);
			}
		} else {
			tableStart = null;
		}
		if (!written) break;
		lineStart = found + 1;
	}
	if (fence === null && tableStart !== null && !(tableLines >= 2 && delimited)) {
		return block.slice(0, tableStart);
	}
	if (fence !== null || lineStart === block.length) return block;
	return block.slice(0, lineStart) + markWrittenLine(block.slice(lineStart));
}

/**
 * A message shown as it is written, block by block: what is written grows at its end, so each block
 * before the last renders once, and only the last renders again as it grows. A table or a code
 * block's opening line holds back until it can show as what it is. Once written, the message keeps
 * its blocks as they came, so that nothing on screen changes as it ends.
 */
export class WrittenMarkdown {
	readonly #render: RenderMarkdownPart;
	#text = '';
	/** Where the blocks of `#text` start, the first at 0. */
	#starts: readonly number[] = [0];
	#blocks: readonly WrittenBlock[] = [];

	constructor(render: RenderMarkdownPart) {
		this.#render = render;
	}

	/** The message as written so far, in its blocks; `writing` is whether more is to come. */
	elements(text: string, writing: boolean): readonly ReactNode[] {
		const unchanged = this.#split(text);
		const blocks = this.#blocks.slice(0, unchanged);
		let codeBlocks = 0;
		let tables = 0;
		for (const { rendered } of blocks) {
			codeBlocks += rendered.codeBlocks;
			tables += rendered.tables;
		}
		for (let index = unchanged; index < this.#starts.length; index += 1) {
			const start = this.#starts[index] ?? 0;
			const whole = text.slice(start, this.#starts[index + 1] ?? text.length);
			const shown = writing && index === this.#starts.length - 1 ? shownWhileWriting(whole) : whole;
			const kept = this.#blocks[index];
			const block =
				kept?.start === start &&
				kept.text === shown &&
				kept.codeBlocksBefore === codeBlocks &&
				kept.tablesBefore === tables
					? kept
					: this.#block(start, shown, codeBlocks, tables);
			blocks.push(block);
			codeBlocks += block.rendered.codeBlocks;
			tables += block.rendered.tables;
		}
		this.#blocks = blocks;
		return blocks.map(({ node }) => node);
	}

	/**
	 * Finds the blocks of `text`, from the last block found before where it only grew since, and says
	 * how many blocks before that one stand as they were.
	 */
	#split(text: string): number {
		const last = this.#starts.at(-1) ?? 0;
		const grew = text.length >= last && text.startsWith(this.#text.slice(0, last));
		const kept = grew ? this.#starts : [0];
		this.#starts = [...kept, ...blockStarts(text, kept.at(-1) ?? 0)];
		this.#text = text;
		return kept.length - 1;
	}

	#block(start: number, text: string, codeBlocks: number, tables: number): WrittenBlock {
		const rendered = this.#render(text, codeBlocks, tables);
		return {
			codeBlocksBefore: codeBlocks,
			node: createElement(Fragment, { key: start }, rendered.elements),
			rendered,
			start,
			tablesBefore: tables,
			text,
		};
	}
}
