import type { FilePathRules } from '../../file-session';

const WINDOWS_RULES: FilePathRules = { caseSensitive: false, os: 'windows', separator: '\\' };
const POSIX_RULES: FilePathRules = { caseSensitive: false, os: 'macos', separator: '/' };

/**
 * Rules that compare the paths of a repository's machine as loosely as any machine does, for a search
 * where one terminal too many does no harm.
 */
export function looseRulesOf(repository: string): FilePathRules {
	return repository.includes('\\') ? WINDOWS_RULES : POSIX_RULES;
}
