import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { GitComparedChange, MemoryGitHistory } from '../../../file-session';
import type { DemoMachine } from '../demo-machines';
import type { DemoTerminal } from '../terminal';

/** A terminal of the simulated Session, as a Panel shows it. */
export interface DemoWorldPresentation {
	customLabel: string | null;
	/** Where its program stands, which a Workspace's first terminal lends the Workspace. */
	directory: string;
	/**
	 * The Server's label: for the main terminal of a Tab created with a name, that name, which a
	 * later rename of the Tab leaves; else the Panel's number for a main terminal, and the next free
	 * number for a child.
	 */
	label: string;
	readonly machine?: DemoMachine | undefined;
	readonly presentationId: TerminalPresentationId;
	readonly terminal: DemoTerminal;
	readonly terminalId: string;
}

export interface DemoWorldPanel {
	readonly children: DemoWorldPresentation[];
	readonly kind: 'panel';
	readonly panelId: string;
	readonly primary: DemoWorldPresentation;
}

export interface DemoWorldSplit {
	first: DemoWorldSlot;
	readonly kind: 'split';
	/** `horizontal` lays its sides out left and right; `vertical`, top and bottom. */
	readonly orientation: 'horizontal' | 'vertical';
	/** The first side's share, from 0.1 to 0.9. */
	ratio: number;
	second: DemoWorldSlot;
	readonly splitId: string;
}

interface DemoWorldSlot {
	node: DemoWorldNode;
	readonly slotId: string;
}

export type DemoWorldNode = DemoWorldPanel | DemoWorldSplit;

export interface DemoWorldTab {
	/** A name a person gave it; null follows its focused terminal. */
	label: string | null;
	/** The default for new terminals. Running terminals retain their own placement. */
	machine?: DemoMachine | undefined;
	root: DemoWorldNode;
	readonly tabId: string;
}

export interface DemoWorldWorkspace {
	readonly directoryId: string;
	label: string;
	readonly path: string;
	projectId: string | null;
	/** The checkout as it is now; a commit or push replaces it. */
	repository: DemoWorldRepository;
	readonly tabs: DemoWorldTab[];
	readonly terminalContextId: string;
	readonly workspaceId: string;
}

export interface DemoWorldProject {
	label: string;
	readonly projectId: string;
}

/** A commit of a checkout's log. */
export interface DemoWorldCommit {
	/** What it changed, for one made while the Session runs; `history` tells it of the others. */
	readonly changes?: readonly GitComparedChange[] | undefined;
	readonly hash: string;
	readonly subject: string;
}

/** One checkout of a repository: its files, its branch and what changed in it since its last commit. */
export interface DemoWorldRepository {
	readonly ahead: number;
	readonly behind: number;
	readonly branch: string;
	/** Files that differ from their last commit, with the committed text; null for a new file. */
	readonly changed: Map<string, string | null>;
	/** The Git directory a linked worktree shares with its main checkout; null for a main checkout. */
	readonly commonDirectory: string | null;
	/** The newest first. */
	readonly commits: readonly DemoWorldCommit[];
	/** Every file by its path inside the checkout, such as `src/app.ts`. */
	readonly files: ReadonlyMap<string, string>;
	/**
	 * The repository's whole history when the Session started, for a checkout in `folder`, with dates
	 * up to `now`; written down only once something reads a graph. Who made the commits that a log
	 * holds, and when, is for the log to say.
	 */
	readonly history: (folder: string, now: number) => MemoryGitHistory;
}

export interface DemoWorld {
	readonly projects: DemoWorldProject[];
	readonly sessionId: string;
	readonly workerId: string;
	readonly workspaces: DemoWorldWorkspace[];
}

export function demoPanelsOf(node: DemoWorldNode): DemoWorldPanel[] {
	return node.kind === 'panel'
		? [node]
		: [...demoPanelsOf(node.first.node), ...demoPanelsOf(node.second.node)];
}

export function demoPresentationsOf(node: DemoWorldNode): DemoWorldPresentation[] {
	return demoPanelsOf(node).flatMap((panel) => [panel.primary, ...panel.children]);
}

/** Puts `replacement` where `target` stands in the tree under `root`; the new root. */
export function replaceDemoNode(
	root: DemoWorldNode,
	target: DemoWorldNode,
	replacement: DemoWorldNode,
): DemoWorldNode {
	if (root === target) return replacement;
	if (root.kind === 'split') {
		root.first.node = replaceDemoNode(root.first.node, target, replacement);
		root.second.node = replaceDemoNode(root.second.node, target, replacement);
	}
	return root;
}

/** The tree without `panel`: its Split gives way to the other side. Null when it was the last Panel. */
export function removeDemoPanel(root: DemoWorldNode, panel: DemoWorldPanel): DemoWorldNode | null {
	if (root === panel) return null;
	if (root.kind === 'panel') return root;
	const first = removeDemoPanel(root.first.node, panel);
	const second = removeDemoPanel(root.second.node, panel);
	if (first === null) return second;
	if (second === null) return first;
	root.first.node = first;
	root.second.node = second;
	return root;
}

/** The Split that holds `node` directly, with the side it holds it on. */
export function demoParentOf(
	root: DemoWorldNode,
	node: DemoWorldNode,
): { readonly side: 'first' | 'second'; readonly split: DemoWorldSplit } | null {
	if (root.kind === 'panel') return null;
	if (root.first.node === node) return { side: 'first', split: root };
	if (root.second.node === node) return { side: 'second', split: root };
	return demoParentOf(root.first.node, node) ?? demoParentOf(root.second.node, node);
}
