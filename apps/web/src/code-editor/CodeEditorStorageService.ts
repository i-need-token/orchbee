import { z } from 'zod';

import type {
	CodeEditorFindBox,
	CodeEditorFindHistory,
	CodeEditorFindOption,
} from './code-editor-find-history';

/** The keys Monaco's find widgets keep what their boxes held under, each a JSON list of texts. */
const FIND_BOXES: ReadonlyMap<string, CodeEditorFindBox> = new Map([
	['workbench.find.history', 'find'],
	['workbench.replace.history', 'replace'],
]);

/** The keys Monaco's find widgets keep their options under, each whether it is on. */
const FIND_OPTIONS: ReadonlyMap<string, CodeEditorFindOption> = new Map([
	['editor.isRegex', 'regex'],
	['editor.matchCase', 'match-case'],
	['editor.preserveCase', 'preserve-case'],
	['editor.wholeWord', 'whole-word'],
]);

const FindTextsSchema = z.array(z.string());

/** An event that never comes, as what is stored changes only by whoever stores it. */
function never(): { dispose(): void } {
	return { dispose: () => undefined };
}

function valueKey(key: string, scope: number): string {
	return `${String(scope)}:${key}`;
}

/**
 * The storage service of Monaco's editors, with the methods of VS Code's that their features call. It
 * holds what they store for as long as the page lives, as Monaco's own does, apart from what the boxes
 * of the find widgets held and how their options were left, which are `history`'s.
 */
export class CodeEditorStorageService {
	public readonly onDidChangeTarget = never;
	public readonly onWillSaveState = never;
	private readonly values = new Map<string, string>();
	private readonly history: CodeEditorFindHistory;

	public constructor(history: CodeEditorFindHistory) {
		this.history = history;
	}

	public get(key: string, scope: number, fallback?: string): string | undefined {
		const box = FIND_BOXES.get(key);
		if (box !== undefined) return JSON.stringify(this.history.read(box));
		const option = FIND_OPTIONS.get(key);
		if (option !== undefined) return String(this.history.isOn(option));
		return this.values.get(valueKey(key, scope)) ?? fallback;
	}

	public getBoolean(key: string, scope: number, fallback?: boolean): boolean | undefined {
		const value = this.get(key, scope);
		return value === undefined ? fallback : value === 'true';
	}

	public getNumber(key: string, scope: number, fallback?: number): number | undefined {
		const value = this.get(key, scope);
		return value === undefined ? fallback : Number.parseInt(value, 10);
	}

	public onDidChangeValue(): typeof never {
		return never;
	}

	public remove(key: string, scope: number): void {
		this.values.delete(valueKey(key, scope));
	}

	public store(key: string, value: unknown, scope: number): void {
		const box = FIND_BOXES.get(key);
		const option = FIND_OPTIONS.get(key);
		if (box !== undefined) this.storeFindTexts(box, String(value));
		else if (option !== undefined) this.history.setOption(option, value === true);
		else if (value === undefined || value === null) this.remove(key, scope);
		else {
			const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
			this.values.set(valueKey(key, scope), text);
		}
	}

	private storeFindTexts(box: CodeEditorFindBox, value: string): void {
		const texts = FindTextsSchema.safeParse(JSON.parse(value));
		if (texts.success) this.history.store(box, texts.data);
	}
}
