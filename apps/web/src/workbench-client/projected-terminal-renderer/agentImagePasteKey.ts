import type { ProjectedTerminalImagePasteKey } from '@orchbee/terminal';

/** The operating system an Agent runs on, where its image key depends on it. */
export type TerminalAgentSystem = 'linux' | 'macos' | 'windows';

/**
 * What a paste into one terminal does beyond typing its text, as the window decides it for that
 * terminal at each paste.
 */
export interface ProjectedTerminalPasteRoute {
	/**
	 * Whether the Session's Server can have the terminal's Host refuse a paste that its program would
	 * not take as one bracketed paste.
	 */
	readonly checkedPastes: boolean;
	/** Whether files copied in a file manager type their paths: only a terminal here opens them. */
	readonly copiedFilePaths: boolean;
	/** The key an image alone sends: the one the Agent in the terminal pastes a clipboard image on. */
	readonly imageKey: ProjectedTerminalImagePasteKey;
	/**
	 * Whether an image pasted alone into a program that turned on kitty paste events is stored on
	 * the terminal's machine and handed to the program, which reads it itself, instead.
	 */
	readonly imagePasteEvents: boolean;
	/**
	 * Whether copied and dropped files, and an image pasted alone, are sent to the machine the
	 * terminal runs on and the paths there typed: a terminal on another machine whose Session
	 * stores them there.
	 */
	readonly transferFiles: boolean;
}

/**
 * The key an Agent pastes a clipboard image on. Claude Code on Windows binds Alt+V, because Windows
 * terminals keep Control+V for their own text paste; the other Agents, and Claude Code elsewhere and
 * in WSL, read the image on Control+V. An Agent this window does not recognize gets Control+V too.
 */
export function agentImagePasteKey(
	agent: string | undefined,
	system: TerminalAgentSystem | undefined,
): ProjectedTerminalImagePasteKey {
	return agent === 'claude' && system === 'windows' ? 'alt+v' : 'control+v';
}
