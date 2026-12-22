import type { FileSessionRegistry } from '../../file-session';
import type { FileOverlayStore } from './FileOverlayRegistry';
import type { FileTabSearchEditorFactory } from './file-tab-search-editor';
import { FileTabContents } from './FileTabContents';

/**
 * The content behind the tabs of one Workbench's Workspaces, each holding from the registry the
 * session of the Workspace's files, or of a terminal's, while it shows one of them. Each lives while
 * its Workspace's overlay does.
 */
export class FileTabContentRegistry {
	private readonly contents = new Map<string, FileTabContents>();
	private readonly searchEditorsOf: (workspaceId: string) => FileTabSearchEditorFactory;
	private readonly sessions: FileSessionRegistry;

	/** `searchEditorsOf` makes the search editors of a Workspace's tabs. */
	public constructor(
		sessions: FileSessionRegistry,
		searchEditorsOf: (workspaceId: string) => FileTabSearchEditorFactory,
	) {
		this.searchEditorsOf = searchEditorsOf;
		this.sessions = sessions;
	}

	/**
	 * The content behind a Workspace's tabs in its overlay `store`, created the first time anything
	 * asks for it; a new overlay for the Workspace starts new content.
	 */
	public of(workspaceId: string, store: FileOverlayStore): FileTabContents {
		const current = this.contents.get(workspaceId);
		if (current?.store === store) return current;
		current?.dispose();
		const contents = new FileTabContents(
			store,
			{
				has: (terminal) => this.sessions.has(terminal),
				hold: (terminal) => this.sessions.hold(workspaceId, terminal),
				subscribe: (listener) => this.sessions.subscribe(listener),
			},
			this.searchEditorsOf(workspaceId),
		);
		this.contents.set(workspaceId, contents);
		return contents;
	}

	/** The content behind a Workspace's tabs in its overlay `store`, if anything has asked for it. */
	public peek(workspaceId: string, store: FileOverlayStore): FileTabContents | null {
		const current = this.contents.get(workspaceId);
		return current?.store === store ? current : null;
	}

	/**
	 * Drops the content of Workspaces that are gone, except where tabs hold unsaved edits, which the
	 * overlay keeps until the person saves or discards them.
	 */
	public retain(workspaceIds: ReadonlySet<string>): void {
		for (const [workspaceId, contents] of this.contents) {
			if (workspaceIds.has(workspaceId)) continue;
			if (contents.store.state.getState().tabs.tabs.some((tab) => tab.unsaved)) continue;
			this.contents.delete(workspaceId);
			contents.dispose();
		}
	}

	/** Drops the content a Workspace that is gone left, with the file session its documents hold. */
	public drop(workspaceId: string): void {
		const contents = this.contents.get(workspaceId);
		this.contents.delete(workspaceId);
		contents?.dispose();
	}

	/** Keeps where every Workspace's tabs are on this device, as the window may be about to go. */
	public keepPositions(): void {
		for (const contents of this.contents.values()) contents.keepPositions();
	}

	/** Lets go of every Workspace's content, as the Workbench or its file sessions go. */
	public dispose(): void {
		this.keepPositions();
		for (const contents of this.contents.values()) contents.dispose();
		this.contents.clear();
	}
}
