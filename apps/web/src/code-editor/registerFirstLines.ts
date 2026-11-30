import type { languages } from './monaco-entry';

/**
 * The first lines that name a file's language where its name does not, as VS Code's built-in
 * languages declare them, for the languages Monaco declares without them or with narrower ones: the
 * program a `#!` line runs, Emacs's shell mode line and cloud-init's YAML.
 */
const FIRST_LINES: readonly languages.ILanguageExtensionPoint[] = [
	{ firstLine: String.raw`^#!\s*/.*\bjulia[0-9.-]*\b`, id: 'julia' },
	{ firstLine: String.raw`^#!.*\bperl\b`, id: 'perl' },
	{ firstLine: String.raw`^#!\s*/.*\bphp\b`, id: 'php' },
	{ firstLine: String.raw`^#!\s*/.*\bpwsh\b`, id: 'powershell' },
	{ firstLine: String.raw`^#!\s*/?.*\bpython[0-9.-]*\b`, id: 'python' },
	{ firstLine: String.raw`^#!\s*/.*\bruby\b`, id: 'ruby' },
	{
		firstLine: String.raw`^#!.*\b(?:ash|bash|csh|dash|dtksh|fish|itcsh|jcsh|ksh|mksh|pdksh|sh|tcsh|yash|zsh)|^#\s*-\*-[^*]*mode:\s*shell-script[^*]*-\*-`,
		id: 'shell',
	},
	{ firstLine: String.raw`^#!.*\b(?:bun|deno|ts-node)\b`, id: 'typescript' },
	{ firstLine: '^#cloud-config', id: 'yaml' },
];

/** Declares the first lines, after Monaco's own, over which they win. */
export function registerFirstLines(target: Pick<typeof languages, 'register'>): void {
	for (const firstLine of FIRST_LINES) target.register(firstLine);
}
