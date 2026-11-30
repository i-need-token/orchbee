import { type FilePathRules, filePathKey, isFilePathWithin } from '../../file-session';

/** The items none of the others holds, as VS Code's `distinctParents`. */
export function distinctParents<Item extends { readonly path: string }>(
	items: readonly Item[],
	rules: FilePathRules,
): readonly Item[] {
	return items.filter(
		(item) =>
			!items.some(
				(other) =>
					other !== item &&
					filePathKey(other.path, rules) !== filePathKey(item.path, rules) &&
					isFilePathWithin(item.path, other.path, rules),
			),
	);
}
