import { markdownImageSource } from '../../../markdownImageSource';
import { sanitizeMarkdown } from '../../../sanitizeMarkdown';
import {
	markdownElementProperties,
	type MarkdownElementProperties,
} from '../../../markdownElementProperties';

/** An element too large to show at once, which shows by runs of its children. */
interface MarkdownContainer {
	/** The element without its children, as the HTML has it, which tells one text's from another's. */
	readonly element: Element;
	readonly name: string;
	/** What the sanitizer kept of its attributes. */
	readonly properties: MarkdownElementProperties;
	/** Its place among the text's containers, in their order, which tells it from the others. */
	readonly serial: number;
}

/** Nodes of a text next to each other, which show at once, and the large elements around them. */
export interface MarkdownRun {
	/** The elements the nodes are in that show by runs, outermost first. */
	readonly containers: readonly MarkdownContainer[];
	/** The source line where its content starts; null where none of it names one. */
	readonly line: number | null;
	/** The nodes, as the HTML has them, which only the sanitizer reads. */
	readonly nodes: DocumentFragment;
	/** Whether the nodes are in an element whose text between its children is only layout. */
	readonly structural: boolean;
	/** About how much showing it takes, in elements. */
	readonly weight: number;
}

/** The HTML that a text rendered to, by runs that can show one after another. */
export interface MarkdownDocument {
	/** Whether the text has an image that the preview does not load. */
	readonly disabled: boolean;
	/** For the run at each index, the source line where what it and the runs after it show starts. */
	readonly linesFrom: readonly number[];
	readonly runs: readonly MarkdownRun[];
}

/** About as long as showing one element takes, in characters of text. */
const CHARACTERS_PER_ELEMENT = 64;
/** The most a run holds, in elements, unless one node holds more by itself. */
const RUN_WEIGHT = 64;
/** An element larger than this shows by runs of its children, where it is one of `CONTAINERS`. */
const CONTAINER_WEIGHT = RUN_WEIGHT * 4;
/** The elements that can show their children a run at a time. */
const CONTAINERS: ReadonlySet<string> = new Set(
	'blockquote dd details div dl figure li ol table tbody tfoot thead ul'.split(' '),
);
/** The elements that hold other elements alone, where the text between those is only layout. */
const STRUCTURAL: ReadonlySet<string> = new Set([
	'colgroup',
	'table',
	'tbody',
	'tfoot',
	'thead',
	'tr',
]);

function weightOf(node: Node): number {
	const text = (node.textContent?.length ?? 0) / CHARACTERS_PER_ELEMENT;
	return node instanceof Element ? node.getElementsByTagName('*').length + 1 + text : text;
}

function lineOf(nodes: readonly Node[]): number | null {
	for (const node of nodes) {
		if (!(node instanceof Element)) continue;
		const named = node.matches('[data-line]') ? node : node.querySelector('[data-line]');
		const line = named?.getAttribute('data-line') ?? '';
		if (/^\d+$/u.test(line)) return Number(line);
	}
	return null;
}

/** The element as a container, with what the sanitizer keeps of it; null where it keeps none. */
function containerOf(element: Element, serial: number): MarkdownContainer | null {
	const shell = element.cloneNode(false);
	if (!(shell instanceof Element)) return null;
	const kept = sanitizeMarkdown(shell).firstElementChild;
	if (kept?.localName !== element.localName) return null;
	const properties = markdownElementProperties(kept);
	return { element: shell, name: kept.localName, properties, serial };
}

/** Splits the children of `parent` into runs, and the children of a large container into their own. */
function split(
	parent: Node,
	containers: readonly MarkdownContainer[],
	runs: MarkdownRun[],
	serials: { next: number },
): void {
	const structural = parent instanceof Element && STRUCTURAL.has(parent.localName);
	let nodes: Node[] = [];
	let weight = 0;
	const end = (): void => {
		const fragment = nodes[0]?.ownerDocument?.createDocumentFragment();
		if (fragment === undefined) return;
		const line = lineOf(nodes);
		fragment.append(...nodes);
		runs.push({ containers, line, nodes: fragment, structural, weight });
		nodes = [];
		weight = 0;
	};
	for (const child of Array.from(parent.childNodes)) {
		const own = weightOf(child);
		const large =
			own > CONTAINER_WEIGHT &&
			child instanceof Element &&
			CONTAINERS.has(child.localName) &&
			child.hasChildNodes();
		const container = large ? containerOf(child, serials.next) : null;
		if (container !== null) {
			end();
			serials.next += 1;
			split(child, [...containers, container], runs, serials);
			continue;
		}
		if (weight + own > RUN_WEIGHT) end();
		nodes.push(child);
		weight += own;
	}
	end();
}

/** Whether the images of a text include one that the preview does not load. */
function hasDisabledImage(body: HTMLElement): boolean {
	const images = body.getElementsByTagName('img');
	if (images.length === 0) return false;
	const shells = body.ownerDocument.createDocumentFragment();
	for (const image of Array.from(images)) shells.append(image.cloneNode(false));
	return Array.from(sanitizeMarkdown(shells).querySelectorAll('img')).some(
		(image) => markdownImageSource(image.getAttribute('src') ?? '').kind === 'insecure',
	);
}

/**
 * Reads the HTML that a text of `lineCount` lines rendered to, in a document apart from the page,
 * and splits it into runs that show one after another: its top-level nodes, gathered while they are
 * small, with the children of a large list, table, section or quote in runs of their own. Only the
 * sanitizer reads the runs' nodes, a run at a time.
 */
export function readMarkdown(html: string, lineCount: number): MarkdownDocument {
	const { body } = new DOMParser().parseFromString(html, 'text/html');
	const disabled = hasDisabledImage(body);
	const runs: MarkdownRun[] = [];
	split(body, [], runs, { next: 0 });
	const linesFrom: number[] = [];
	let next = lineCount;
	for (let index = runs.length - 1; index >= 0; index -= 1) {
		next = runs[index]?.line ?? next;
		linesFrom[index] = next;
	}
	return { disabled, linesFrom, runs };
}

/** Whether two runs show the same, in elements that show the same. */
export function sameRun(run: MarkdownRun, other: MarkdownRun): boolean {
	return (
		run.structural === other.structural &&
		run.containers.length === other.containers.length &&
		run.containers.every((container, index) => {
			const otherElement = other.containers[index]?.element;
			return otherElement !== undefined && container.element.isEqualNode(otherElement);
		}) &&
		run.nodes.isEqualNode(other.nodes)
	);
}
