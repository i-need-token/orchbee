import type { FilePathRules } from './file-resource';

/**
 * A path's comparison key on a machine with these rules: its spelling as given, lowercased where
 * the machine ignores case, as VS Code's comparison keys do, and composed (NFC) on macOS, whose
 * volumes find a name in either Unicode form and whose backend composes every name it reads.
 */
export function filePathKey(path: string, rules: FilePathRules): string {
	const composed = rules.os === 'macos' ? path.normalize('NFC') : path;
	return rules.caseSensitive ? composed : composed.toLowerCase();
}
