import type { ProjectedTerminalSideEffectResult } from '@orchbee/terminal';
import type { WorkbenchTerminalBellEffect } from '../../workbench';

type ProjectedTerminalClipboardReadResult =
	| { readonly kind: 'completed'; readonly text: string }
	| { readonly code: string; readonly kind: 'failed'; readonly retryable: boolean }
	| { readonly kind: 'cancelled' };

/** Where the files of one drop or paste are on this computer. */
interface ProjectedTerminalFileDrop {
	/** Each file's path in the event's order; empty for one that is nowhere on disk. */
	readonly paths: readonly string[];
	/** The paths as a terminal here types them; empty for none. */
	readonly text: string;
}

export interface ProjectedTerminalPlatformEffects {
	readonly isClipboardWriteAvailable?: () => boolean;
	readonly playBellSound?: (event: WorkbenchTerminalBellEffect) => void;
	readonly showBellNotification?: (event: WorkbenchTerminalBellEffect) => void;
	readonly openExternal?: (
		target: string,
	) => ProjectedTerminalSideEffectResult | Promise<ProjectedTerminalSideEffectResult>;
	/**
	 * Where the files of a drop or a paste are on this computer, asked as the event arrives and read
	 * after it; null when it carried none. Only Desktop supplies it, so elsewhere a terminal takes no
	 * file drops and pastes no paths.
	 */
	readonly takeFileDrop?: () => Promise<ProjectedTerminalFileDrop | null>;
	readonly readClipboardText?: () =>
		| ProjectedTerminalClipboardReadResult
		| Promise<ProjectedTerminalClipboardReadResult>;
	readonly writeClipboardText?: (
		text: string,
	) => ProjectedTerminalSideEffectResult | Promise<ProjectedTerminalSideEffectResult>;
}
