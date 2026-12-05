function parentOf(path: string): string | null {
	const index = path.lastIndexOf('/');
	if (index <= 0) return path === '/' ? null : '/';
	return path.slice(0, index);
}

function nameOf(path: string): string {
	return path.slice(path.lastIndexOf('/') + 1);
}

/** The simulated machine's files, by absolute path, as the demo shells read them. */
export class DemoFiles {
	readonly #contents = new Map<string, string>();
	/** Each folder's entries by name, true for a folder. */
	readonly #folders = new Map<string, Map<string, boolean>>([['/', new Map()]]);

	public write(path: string, content: string): void {
		this.#contents.set(path, content);
		this.#link(path, false);
	}

	public read(path: string): string | null {
		return this.#contents.get(path) ?? null;
	}

	public isFolder(path: string): boolean {
		return this.#folders.has(path);
	}

	/** A folder's entries, folders first and then by name, or null where no folder is. */
	public list(
		path: string,
	): readonly { readonly directory: boolean; readonly name: string }[] | null {
		const entries = this.#folders.get(path);
		if (entries === undefined) return null;
		return [...entries]
			.map(([name, directory]) => ({ directory, name }))
			.sort((left, right) => {
				if (left.directory !== right.directory) return left.directory ? -1 : 1;
				return left.name.localeCompare(right.name, 'en');
			});
	}

	/** Every file under `folder`, with its path inside it. */
	public filesUnder(folder: string): readonly (readonly [string, string])[] {
		const prefix = folder.endsWith('/') ? folder : `${folder}/`;
		return [...this.#contents]
			.filter(([path]) => path.startsWith(prefix))
			.map(([path, content]) => [path.slice(prefix.length), content] as const);
	}

	#link(path: string, directory: boolean): void {
		const parent = parentOf(path);
		if (parent === null) return;
		let entries = this.#folders.get(parent);
		if (entries === undefined) {
			entries = new Map();
			this.#folders.set(parent, entries);
			this.#link(parent, true);
		}
		entries.set(nameOf(path), directory);
		if (directory && !this.#folders.has(path)) this.#folders.set(path, new Map());
	}
}
