import { z } from 'zod';

import { OperationFailure, type OperationRun } from './page-operations';
import { CURSOR_SCAN_EXPRESSION, HINT_FUNCTION } from './page-scripts';
import type { PageDebugger } from './PageDebugger';

/** Roles a person acts on, each of which gets a reference. */
const INTERACTIVE_ROLES = new Set([
	'button',
	'link',
	'textbox',
	'checkbox',
	'radio',
	'combobox',
	'listbox',
	'menuitem',
	'menuitemcheckbox',
	'menuitemradio',
	'option',
	'searchbox',
	'slider',
	'spinbutton',
	'switch',
	'tab',
	'treeitem',
	'DisclosureTriangle',
	'ColorWell',
	'Iframe',
]);
const TABLE_CELL_ROLES = new Set(['cell', 'gridcell', 'columnheader', 'rowheader']);
/** Roles that get a reference only with a name, as landmarks to read by. */
const CONTENT_ROLES = new Set(['heading', 'listitem', 'article', 'region', 'main', 'navigation']);
const ZERO_WIDTH = /[​-‍⁠﻿]/gu;
/** How deep a snapshot follows frames within frames. */
const MAXIMUM_FRAME_DEPTH = 4;
/** References one operator holds in one load at most, after which a read starts them anew. */
const MAXIMUM_REFERENCES = 50_000;

const ValueSchema = z.object({ value: z.unknown().optional() }).optional();
const AXNodeSchema = z.object({
	backendDOMNodeId: z.number().int().optional(),
	childIds: z.array(z.string()).optional(),
	ignored: z.boolean().optional(),
	name: ValueSchema,
	nodeId: z.string(),
	properties: z
		.array(z.object({ name: z.string(), value: z.object({ value: z.unknown().optional() }) }))
		.optional(),
	role: ValueSchema,
	value: ValueSchema,
});
type AXNode = z.infer<typeof AXNodeSchema>;
const AXTreeSchema = z.object({ nodes: z.array(AXNodeSchema) });
const HandleSchema = z.object({ result: z.object({ objectId: z.string().optional() }) });
const CursorInfosSchema = z.object({
	result: z.object({
		value: z.array(
			z.object({
				hasCursorPointer: z.boolean(),
				hasOnClick: z.boolean(),
				hasTabIndex: z.boolean(),
				hiddenInputChecked: z.string().nullable(),
				hiddenInputType: z.string().nullable(),
				isEditable: z.boolean(),
				isNative: z.boolean(),
				text: z.string(),
			}),
		),
	}),
});
const PropertiesSchema = z.object({
	result: z.array(
		z.object({ name: z.string(), value: z.object({ objectId: z.string().optional() }).optional() }),
	),
});
const DescribedNodeSchema = z.object({
	node: z.object({
		attributes: z.array(z.string()).optional(),
		backendNodeId: z.number().int(),
		frameId: z.string().optional(),
	}),
});

/** An element that only its pointer cursor, click handler, tab stop or editability makes a control. */
interface CursorInfo {
	readonly hints: readonly string[];
	readonly hiddenInputChecked: string | null;
	readonly hiddenInputType: 'checkbox' | 'radio' | null;
	readonly kind: 'clickable' | 'editable' | 'focusable';
	/** A native tag, dropped when the accessibility tree already gives it an interactive role. */
	readonly native: boolean;
	readonly text: string;
}

interface TreeNode {
	role: string;
	name: string;
	readonly value: string | undefined;
	readonly level: number | undefined;
	checked: string | undefined;
	readonly expanded: boolean | undefined;
	readonly selected: boolean | undefined;
	readonly disabled: boolean | undefined;
	readonly required: boolean | undefined;
	readonly backendNodeId: number | undefined;
	readonly children: number[];
	ref?: number;
	hint?: string;
	cursor?: CursorInfo;
	/** An iframe's label when its accessible name is empty. */
	frameLabel?: string | undefined;
	/** The snapshot of the frame an iframe shows, one line each. */
	frameLines?: readonly string[];
}

/** The references of one operator in one load: each element keeps its number while the load lasts. */
interface ReferenceTable {
	readonly loadId: string;
	readonly numbers: Map<number, number>;
	readonly elements: Map<number, number>;
}

function text(value: z.infer<typeof ValueSchema>): string {
	const held = value?.value;
	if (typeof held === 'string') return held;
	if (typeof held === 'number' || typeof held === 'boolean') return String(held);
	return '';
}

function optionalText(value: z.infer<typeof ValueSchema>): string | undefined {
	const held = value?.value;
	if (typeof held === 'string' && held !== '') return held;
	return typeof held === 'number' ? String(held) : undefined;
}

/** A checked state as the snapshot prints it: `true`, `false` or `mixed`. */
function checkedState(checked: unknown): string | undefined {
	if (checked === undefined) return undefined;
	return typeof checked === 'string' || typeof checked === 'boolean' ? String(checked) : 'false';
}

function treeNode(node: AXNode): TreeNode {
	let role = text(node.role);
	if (role === 'IframePresentational') role = 'Iframe';
	const property = (name: string): unknown =>
		node.properties?.find((candidate) => candidate.name === name)?.value.value;
	const flag = (name: string): boolean | undefined => {
		const held = property(name);
		return typeof held === 'boolean' ? held : undefined;
	};
	const level = property('level');
	const ignored = (node.ignored === true && role !== 'RootWebArea') || role === 'InlineTextBox';
	return {
		backendNodeId: ignored ? undefined : node.backendDOMNodeId,
		checked: ignored ? undefined : checkedState(property('checked')),
		children: [],
		disabled: ignored ? undefined : flag('disabled'),
		expanded: ignored ? undefined : flag('expanded'),
		level: !ignored && typeof level === 'number' ? level : undefined,
		name: ignored ? '' : text(node.name),
		required: ignored ? undefined : flag('required'),
		role: ignored ? '' : role,
		selected: ignored ? undefined : flag('selected'),
		value: ignored ? undefined : optionalText(node.value),
	};
}

/** The tree of a frame's accessibility nodes, with its roots. */
function buildTree(nodes: readonly AXNode[]): { nodes: TreeNode[]; roots: number[] } {
	const indices = new Map(nodes.map((node, index) => [node.nodeId, index]));
	const tree = nodes.map(treeNode);
	const isChild = new Set<number>();
	for (const [index, node] of nodes.entries()) {
		for (const childId of node.childIds ?? []) {
			const child = indices.get(childId);
			if (child === undefined || child === index) continue;
			tree[index]?.children.push(child);
			isChild.add(child);
		}
	}
	return {
		nodes: tree,
		roots: tree.flatMap((_node, index) => (isChild.has(index) ? [] : [index])),
	};
}

/** The name a snapshot prints: the accessible name, or the element's text when that is empty. */
function label(node: TreeNode): string {
	return node.cursor !== undefined && node.name === '' ? node.cursor.text : node.name;
}

/** The name a snapshot prints for an element with a reference, an iframe's own label among them. */
function printedName(node: TreeNode): string {
	if (node.name !== '') return node.name;
	return node.role === 'Iframe' ? (node.frameLabel ?? '') : label(node);
}

function cursorKind(info: {
	readonly hasCursorPointer: boolean;
	readonly hasOnClick: boolean;
	readonly isEditable: boolean;
}): CursorInfo['kind'] {
	if (info.hasCursorPointer || info.hasOnClick) return 'clickable';
	return info.isEditable ? 'editable' : 'focusable';
}

function printable(name: string): string {
	return name.replaceAll(' ', ' ').replaceAll(ZERO_WIDTH, '');
}

function isControl(node: TreeNode): boolean {
	return node.cursor !== undefined || (INTERACTIVE_ROLES.has(node.role) && node.role !== 'Iframe');
}

/** One line per element with a reference, each nested under the referenced element it is in. */
function render(nodes: readonly TreeNode[], roots: readonly number[]): string[] {
	const lines: string[] = [];
	const seen = new Set<number>();
	const visit = (index: number, depth: number): void => {
		const node = nodes[index];
		if (node === undefined || seen.has(index)) return;
		seen.add(index);
		if (node.ref === undefined || node.role === 'RootWebArea' || node.role === 'WebArea') {
			for (const child of node.children) visit(child, depth);
			return;
		}
		const indent = '  '.repeat(depth);
		let line = `${indent}- ${node.role}`;
		const name = printedName(node);
		if (name !== '') line += ` ${JSON.stringify(printable(name))}`;
		const attributes: string[] = [];
		if (node.level !== undefined) attributes.push(`level=${node.level}`);
		if (node.checked !== undefined) attributes.push(`checked=${node.checked}`);
		if (node.expanded !== undefined) attributes.push(`expanded=${node.expanded}`);
		if (node.selected === true) attributes.push('selected');
		if (node.disabled === true) attributes.push('disabled');
		if (node.required === true) attributes.push('required');
		attributes.push(`ref=e${node.ref}`);
		line += ` [${attributes.join(', ')}]`;
		if (node.hint !== undefined) line += ` hint=${JSON.stringify(node.hint)}`;
		if (node.cursor !== undefined) line += ` ${node.cursor.kind} [${node.cursor.hints.join(', ')}]`;
		// A value is the page's text: on one line, it cannot pass for elements of its own.
		const value = node.value?.replaceAll(/\s+/gu, ' ');
		if (value !== undefined && value !== '' && value !== node.name) line += `: ${value}`;
		lines.push(line);
		for (const frameLine of node.frameLines ?? []) lines.push(`${indent}  ${frameLine}`);
		for (const child of node.children) visit(child, depth + 1);
	};
	for (const root of roots) visit(root, 0);
	return lines;
}

/**
 * The element references of one page instance, as agent-browser gives them: a snapshot lists the
 * interactive elements, the named landmarks and table cells, each with a number `@eN`. A number
 * holds for the operator who read it and the load it was read in, and an element keeps its number
 * across reads of that load; numbers are never used twice in the instance, so a reference that no
 * longer holds names nothing else.
 */
export class PageReferences {
	#next = 1;
	readonly #tables = new Map<string, ReferenceTable>();

	/** Drops every operator's references, as a new load does. */
	clear(): void {
		this.#tables.clear();
	}

	/** The element reference `element` of `operator` names in load `loadId`. */
	element(operator: string, element: number, loadId: string): number {
		const table = this.#tables.get(operator);
		const backendNodeId = table?.loadId === loadId ? table.elements.get(element) : undefined;
		if (backendNodeId === undefined) throw new OperationFailure('element-stale');
		return backendNodeId;
	}

	/**
	 * The reference of element `backendNodeId` for `operator` in load `loadId`, as for an element the
	 * person picked for an Agent: the number the element has for that operator, or a new one.
	 */
	issue(operator: string, backendNodeId: number, loadId: string): number {
		return this.#number(this.#table(operator, loadId), backendNodeId);
	}

	/** Reads the page's interactive elements for `operator`, giving each its reference. */
	async snapshot(
		debug: PageDebugger,
		run: OperationRun,
		operator: string,
		loadId: string,
	): Promise<string> {
		const table = this.#table(operator, loadId);
		const lines = await this.#frame(debug, run, table, undefined, 0, new Set());
		const snapshot = lines.join('\n').trim();
		return snapshot === '' ? '(no interactive elements)' : snapshot;
	}

	async #frame(
		debug: PageDebugger,
		run: OperationRun,
		table: ReferenceTable,
		frameId: string | undefined,
		depth: number,
		visited: Set<string>,
	): Promise<string[]> {
		const { nodes: axNodes } = AXTreeSchema.parse(
			await run.within(
				debug.send('Accessibility.getFullAXTree', frameId === undefined ? {} : { frameId }),
			),
		);
		const { nodes, roots } = buildTree(axNodes);
		// Only the top document is scanned: a frame's elements are not the top document's nodes.
		const cursor =
			frameId === undefined
				? await this.#cursorElements(debug, run)
				: new Map<number, CursorInfo>();
		for (const node of nodes) {
			const { backendNodeId } = node;
			const info = backendNodeId === undefined ? undefined : cursor.get(backendNodeId);
			if (backendNodeId === undefined || info === undefined) continue;
			if (info.native && INTERACTIVE_ROLES.has(node.role) && node.role !== 'Iframe') {
				cursor.delete(backendNodeId);
				continue;
			}
			// A label around a hidden radio or checkbox stands for that control, as the tree leaves it out.
			if ((node.role === 'LabelText' || node.role === 'generic') && info.hiddenInputType !== null) {
				node.role = info.hiddenInputType;
				if (node.name === '') node.name = info.text;
				if (info.hiddenInputChecked !== null) node.checked = info.hiddenInputChecked;
			}
		}
		for (const node of nodes) {
			const { backendNodeId } = node;
			if (backendNodeId === undefined) continue;
			const info = cursor.get(backendNodeId);
			const referenced =
				INTERACTIVE_ROLES.has(node.role) ||
				TABLE_CELL_ROLES.has(node.role) ||
				(CONTENT_ROLES.has(node.role) && node.name !== '') ||
				info !== undefined;
			if (!referenced) continue;
			node.ref = this.#number(table, backendNodeId);
			if (info !== undefined) node.cursor = info;
		}
		await run.within(this.#hint(debug, nodes));
		if (depth < MAXIMUM_FRAME_DEPTH) await this.#frames(debug, run, table, nodes, depth, visited);
		return render(nodes, roots);
	}

	/** The references of `operator` in load `loadId`, which start anew past their bound. */
	#table(operator: string, loadId: string): ReferenceTable {
		let table = this.#tables.get(operator);
		if (table?.loadId !== loadId || table.elements.size >= MAXIMUM_REFERENCES) {
			table = { elements: new Map(), loadId, numbers: new Map() };
			this.#tables.set(operator, table);
		}
		return table;
	}

	#number(table: ReferenceTable, backendNodeId: number): number {
		const held = table.numbers.get(backendNodeId);
		if (held !== undefined) return held;
		const number = this.#next;
		this.#next += 1;
		table.numbers.set(backendNodeId, number);
		table.elements.set(number, backendNodeId);
		return number;
	}

	/** Gives each control whose role and label others share, or that has no label, a hint. */
	async #hint(debug: PageDebugger, nodes: readonly TreeNode[]): Promise<void> {
		const counts = new Map<string, number>();
		const referenced = nodes.filter((node) => node.ref !== undefined);
		const key = (node: TreeNode): string => `${node.role}\n${label(node)}`;
		for (const node of referenced) counts.set(key(node), (counts.get(key(node)) ?? 0) + 1);
		const targets = referenced.filter(
			(node) => isControl(node) && (label(node) === '' || (counts.get(key(node)) ?? 0) > 1),
		);
		await Promise.all(
			targets.map(async (node) => {
				if (node.backendNodeId === undefined) return;
				const objectId = await debug.element(node.backendNodeId);
				if (objectId === null) return;
				const hint = await debug.call(objectId, HINT_FUNCTION).catch(() => null);
				if (typeof hint === 'string' && hint !== '') node.hint = hint;
			}),
		);
	}

	/** Reads the frames the snapshot's iframes show into it, each once, skipping what it cannot read. */
	async #frames(
		debug: PageDebugger,
		run: OperationRun,
		table: ReferenceTable,
		nodes: readonly TreeNode[],
		depth: number,
		visited: Set<string>,
	): Promise<void> {
		for (const node of nodes) {
			if (node.role !== 'Iframe' || node.ref === undefined || node.backendNodeId === undefined) {
				continue;
			}
			let frameId: string | undefined;
			try {
				const described = DescribedNodeSchema.parse(
					await run.within(
						debug.send('DOM.describeNode', { backendNodeId: node.backendNodeId, depth: 1 }),
					),
				);
				const attributes = described.node.attributes ?? [];
				const attribute = (name: string): string | undefined => {
					const index = attributes.indexOf(name);
					return index % 2 === 0 ? attributes[index + 1] : undefined;
				};
				node.frameLabel = attribute('title') ?? attribute('name');
				frameId = described.node.frameId;
			} catch (error) {
				run.check();
				if (error instanceof OperationFailure) throw error;
				continue;
			}
			if (frameId === undefined || visited.has(frameId)) continue;
			visited.add(frameId);
			try {
				// A frame of another site runs in its own process, which this session does not reach.
				const lines = await this.#frame(debug, run, table, frameId, depth + 1, visited);
				if (lines.length > 0) node.frameLines = lines;
			} catch (error) {
				run.check();
				if (error instanceof OperationFailure) throw error;
			}
		}
	}

	/** The top document's elements a cursor, click handler, tab stop or editability makes controls. */
	async #cursorElements(debug: PageDebugger, run: OperationRun): Promise<Map<number, CursorInfo>> {
		const found = new Map<number, CursorInfo>();
		try {
			const scan = HandleSchema.parse(
				await run.within(
					debug.send('Runtime.evaluate', {
						expression: CURSOR_SCAN_EXPRESSION,
						objectGroup: debug.objectGroup,
						returnByValue: false,
					}),
				),
			).result.objectId;
			if (scan === undefined) return found;
			const [infos, elements] = await run.within(
				Promise.all([
					debug.send('Runtime.callFunctionOn', {
						functionDeclaration: 'function () { return this.infos; }',
						objectId: scan,
						returnByValue: true,
					}),
					debug.send('Runtime.callFunctionOn', {
						functionDeclaration: 'function () { return this.els; }',
						objectGroup: debug.objectGroup,
						objectId: scan,
						returnByValue: false,
					}),
				]),
			);
			const values = CursorInfosSchema.parse(infos).result.value;
			const list = HandleSchema.parse(elements).result.objectId;
			if (list === undefined || values.length === 0) return found;
			const properties = PropertiesSchema.parse(
				await run.within(
					debug.send('Runtime.getProperties', { objectId: list, ownProperties: true }),
				),
			).result;
			await run.within(
				Promise.all(
					values.map(async (value, index) => {
						const objectId = properties.find((property) => property.name === String(index))?.value
							?.objectId;
						if (objectId === undefined) return;
						const described = DescribedNodeSchema.safeParse(
							await debug.send('DOM.describeNode', { objectId }).catch(() => null),
						);
						if (!described.success) return;
						const hints: string[] = [];
						if (value.hasCursorPointer) hints.push('cursor:pointer');
						if (value.hasOnClick) hints.push('onclick');
						if (value.hasTabIndex) hints.push('tabindex');
						if (value.isEditable) hints.push('contenteditable');
						found.set(described.data.node.backendNodeId, {
							hiddenInputChecked: value.hiddenInputChecked,
							hiddenInputType:
								value.hiddenInputType === 'radio' || value.hiddenInputType === 'checkbox'
									? value.hiddenInputType
									: null,
							hints,
							kind: cursorKind(value),
							native: value.isNative,
							text: value.text.trim(),
						});
					}),
				),
			);
		} catch (error) {
			run.check();
			if (error instanceof OperationFailure) throw error;
		}
		return found;
	}
}
