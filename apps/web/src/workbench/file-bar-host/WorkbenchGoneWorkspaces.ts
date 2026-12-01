import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchFileSaveTarget } from './file-save-targets';
import type { WorkbenchUnsavedFile } from './listUnsavedFiles';

interface WorkbenchGoneWorkspacesOptions {
	/** What the card of a gone Workspace says about its unsaved files, with Save All and Discard. */
	readonly describe: (
		workspaceName: string,
		files: readonly WorkbenchUnsavedFile[],
	) => { readonly buttons: readonly [save: string, discard: string]; readonly message: string };
	/** Drops a gone Workspace's tabs, and with them their text and the file session it holds. */
	readonly drop: (workspaceId: string) => void;
	readonly notify: WorkbenchNotificationQueue['notify'];
	/** Saves a file, saying on a card why one failed, and answers whether it saved. */
	readonly save: (target: WorkbenchFileSaveTarget) => Promise<boolean>;
	/** The window's unsaved files. */
	readonly unsavedFiles: () => readonly WorkbenchUnsavedFile[];
	/** The Workspaces whose tabs hold unsaved edits. */
	readonly unsavedWorkspaces: () => readonly string[];
	/** Hears that a Workspace went with unsaved files, so what showed it in its overlay goes. */
	readonly went: (workspaceId: string) => void;
}

/** A gone Workspace whose unsaved files wait for the person. */
interface KeptWorkspace {
	/** The card about them; null once the person answered or closed it. */
	card: AbortController | null;
	/** The files it told of, so that it comes back once they change. */
	files: string;
	/** The card's Save All runs. */
	saving: boolean;
}

/**
 * The Workspaces that went while files of theirs held unsaved edits, as another Client closes one:
 * a Workspace this window closes asks first. Their tabs stay in memory behind a card each, which
 * offers Save All and Discard, until every file is saved or given up; the Workspace's text and file
 * session go only then. What fails to save says why on its own card and stays behind a new one. A
 * card the person closes leaves the files where they are, and a quit asks about them. Edits the
 * person let go before the Workspace went go with it.
 */
export class WorkbenchGoneWorkspaces {
	private readonly kept = new Map<string, KeptWorkspace>();
	/** The window's Workspaces; null until they are known. */
	private listed: ReadonlySet<string> | null = null;
	private readonly names = new Map<string, string>();
	private readonly options: WorkbenchGoneWorkspacesOptions;
	private refreshing = false;

	public constructor(options: WorkbenchGoneWorkspacesOptions) {
		this.options = options;
	}

	/** Whether the window lists a Workspace no longer. */
	public isGone(workspaceId: string): boolean {
		return this.listed?.has(workspaceId) === false;
	}

	/** What a Workspace is called, or was as the window listed it last; null for one it never did. */
	public nameOf(workspaceId: string): string | null {
		return this.names.get(workspaceId) ?? null;
	}

	/** Names a Workspace that went before this File Bar came, as the one before it called it. */
	public noteName(workspaceId: string, name: string): void {
		if (!this.names.has(workspaceId)) this.names.set(workspaceId, name);
	}

	/** Takes the window's Workspaces as they are from now on. */
	public follow(workspaces: readonly { readonly id: string; readonly name: string }[]): void {
		this.listed = new Set(workspaces.map(({ id }) => id));
		for (const { id, name } of workspaces) this.names.set(id, name);
		this.refresh();
	}

	/** The window's tabs changed, so what they leave unsaved is read once they are through. */
	public readonly tabsChanged = (): void => {
		if (this.refreshing) return;
		this.refreshing = true;
		queueMicrotask(() => {
			this.refreshing = false;
			this.refresh();
		});
	};

	/** Withdraws every card, as the File Bar goes. */
	public dispose(): void {
		this.listed = null;
		for (const { card } of this.kept.values()) card?.abort();
		this.kept.clear();
	}

	private refresh(): void {
		const { listed } = this;
		if (listed === null) return;
		const gone = new Map<string, WorkbenchUnsavedFile[]>();
		for (const file of this.options.unsavedFiles()) {
			const { document, workspaceId } = file.target;
			if (listed.has(workspaceId) || document.wasLetGo) continue;
			const files = gone.get(workspaceId);
			if (files === undefined) gone.set(workspaceId, [file]);
			else files.push(file);
		}
		for (const id of new Set([...this.kept.keys(), ...this.options.unsavedWorkspaces()])) {
			if (!gone.has(id)) this.settled(id, listed);
		}
		for (const [id, files] of gone) this.show(id, files);
		for (const id of this.names.keys()) {
			if (!listed.has(id) && !this.kept.has(id)) this.names.delete(id);
		}
	}

	/** Nothing of a Workspace is left to ask about: it is back, or its files were saved or given up. */
	private settled(workspaceId: string, listed: ReadonlySet<string>): void {
		const kept = this.kept.get(workspaceId);
		this.kept.delete(workspaceId);
		kept?.card?.abort();
		if (!listed.has(workspaceId)) this.options.drop(workspaceId);
	}

	private show(workspaceId: string, files: readonly WorkbenchUnsavedFile[]): void {
		let kept = this.kept.get(workspaceId);
		if (kept === undefined) {
			kept = { card: null, files: '', saving: false };
			this.kept.set(workspaceId, kept);
			this.options.went(workspaceId);
		}
		const told = files.map(({ id }) => id).join('\n');
		if (kept.saving || kept.files === told) return;
		kept.card?.abort();
		const card = new AbortController();
		kept.card = card;
		kept.files = told;
		const shown = kept;
		void this.options
			.notify({
				...this.options.describe(this.nameOf(workspaceId) ?? '', files),
				severity: 'warning',
				signal: card.signal,
			})
			.then((outcome) => {
				if (shown.card !== card) return;
				shown.card = null;
				if (outcome.kind !== 'chosen') return;
				if (outcome.index === 0) void this.saveAll(workspaceId, shown);
				else if (this.listed !== null) this.settled(workspaceId, this.listed);
			});
	}

	private async saveAll(workspaceId: string, kept: KeptWorkspace): Promise<void> {
		kept.saving = true;
		const files = this.options
			.unsavedFiles()
			.filter(({ target }) => target.workspaceId === workspaceId);
		await Promise.all(files.map(({ target }) => this.options.save(target)));
		kept.saving = false;
		// What is still unsaved waits for the person again.
		kept.files = '';
		this.refresh();
	}
}
