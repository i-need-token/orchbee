import type { DemoDiffLine } from '../programs';
import { expandDemoTabs } from '../screen';

/** Lines of context `git diff` keeps around each change. */
const CONTEXT = 3;
/** Agents show a tab as two columns, so a diff fits a narrow Panel. */
const AGENT_TAB_WIDTH = 2;

type Step = { readonly kind: ' ' | '+' | '-'; readonly text: string };

function linesOf(text: string): string[] {
	return text === '' ? [] : text.replace(/\n$/u, '').split('\n');
}

function steps(before: readonly string[], after: readonly string[]): Step[] {
	// The longest common subsequence, from the end, as the demo's files are a few dozen lines.
	const lengths: number[][] = Array.from({ length: before.length + 1 }, () =>
		Array.from({ length: after.length + 1 }, () => 0),
	);
	for (let i = before.length - 1; i >= 0; i -= 1) {
		const row = lengths[i];
		const below = lengths[i + 1];
		if (row === undefined || below === undefined) continue;
		for (let j = after.length - 1; j >= 0; j -= 1) {
			row[j] =
				before[i] === after[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
		}
	}
	const result: Step[] = [];
	let i = 0;
	let j = 0;
	while (i < before.length || j < after.length) {
		const left = before[i];
		const right = after[j];
		if (left !== undefined && right !== undefined && left === right) {
			result.push({ kind: ' ', text: left });
			i += 1;
			j += 1;
		} else if (
			left !== undefined &&
			(right === undefined || (lengths[i + 1]?.[j] ?? 0) >= (lengths[i]?.[j + 1] ?? 0))
		) {
			// Removed lines come before the lines that replace them, as `git diff` prints them.
			result.push({ kind: '-', text: left });
			i += 1;
		} else if (right !== undefined) {
			result.push({ kind: '+', text: right });
			j += 1;
		}
	}
	return result;
}

function changed(step: Step | undefined): boolean {
	return step !== undefined && step.kind !== ' ';
}

/**
 * What an Agent shows of an edit: the changed lines, with one unchanged line on either side of each
 * run of changes, numbered from `firstLine`, where `before` starts in its file.
 */
export function diffDemoLines(before: string, after: string, firstLine = 1): DemoDiffLine[] {
	const all = steps(linesOf(before), linesOf(after));
	let oldLine = firstLine;
	let newLine = firstLine;
	const numbered = all.map((step) => {
		const line = step.kind === '-' ? oldLine : newLine;
		if (step.kind !== '+') oldLine += 1;
		if (step.kind !== '-') newLine += 1;
		return { line, sign: step.kind, text: expandDemoTabs(step.text, AGENT_TAB_WIDTH) };
	});
	return numbered.filter(
		(_, index) => changed(all[index]) || changed(all[index - 1]) || changed(all[index + 1]),
	);
}

/**
 * The unified diff `git diff` prints for one file, from its committed text, or from nothing for a
 * new file.
 */
export function diffDemoText(path: string, before: string | null, after: string): string[] {
	const all = steps(before === null ? [] : linesOf(before), linesOf(after));
	const lines = [
		`diff --git a/${path} b/${path}`,
		...(before === null ? ['new file mode 100644'] : []),
		before === null ? '--- /dev/null' : `--- a/${path}`,
		`+++ b/${path}`,
	];
	let index = 0;
	while (index < all.length) {
		while (index < all.length && all[index]?.kind === ' ') index += 1;
		if (index >= all.length) break;
		const start = Math.max(0, index - CONTEXT);
		let end = index;
		let quiet = 0;
		while (end < all.length && quiet <= CONTEXT * 2) {
			quiet = all[end]?.kind === ' ' ? quiet + 1 : 0;
			end += 1;
		}
		end = Math.min(all.length, end - Math.max(0, quiet - CONTEXT));
		const hunk = all.slice(start, end);
		const oldStart = all.slice(0, start).filter((step) => step.kind !== '+').length + 1;
		const newStart = all.slice(0, start).filter((step) => step.kind !== '-').length + 1;
		const oldCount = hunk.filter((step) => step.kind !== '+').length;
		const newCount = hunk.filter((step) => step.kind !== '-').length;
		lines.push(
			`@@ -${oldCount === 0 ? 0 : oldStart},${oldCount} +${newStart},${newCount} @@`,
			...hunk.map((step) => `${step.kind}${step.text}`),
		);
		index = end;
	}
	return lines;
}
