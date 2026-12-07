/** The simulated machine's files, by absolute path, as the demo shells read them. */
export class DemoFiles {
	readonly #contents = new Map<string, string>();

	public write(path: string, content: string): void {
		this.#contents.set(path, content);
	}

	public read(path: string): string | null {
		return this.#contents.get(path) ?? null;
	}

	/** Every file under `folder`, with its path inside it. */
	public filesUnder(folder: string): readonly (readonly [string, string])[] {
		const prefix = folder.endsWith('/') ? folder : `${folder}/`;
		return [...this.#contents]
			.filter(([path]) => path.startsWith(prefix))
			.map(([path, content]) => [path.slice(prefix.length), content] as const);
	}
}
