import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import type {
	ProjectedAttachmentBootstrap,
	ProjectedTerminalCommand,
	TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

/**
 * `refused` means the request was turned down or never left; `busy` that it was turned down because
 * the terminal's machine had no room for another window to type into it, which the attachment then
 * asks for again by itself; `unknown` means it may have taken effect, so repeating it is the way to
 * be sure.
 */
export type ProjectedTerminalTakeControlOutcome = 'acquired' | 'busy' | 'refused' | 'unknown';

/**
 * What carrying a paste's files to the machine a terminal runs on came to: where each was stored, in
 * their order, and how that machine spells paths, or why none of them is to be typed.
 */
export type ProjectedTerminalFileTransfer =
	| {
			readonly kind: 'stored';
			readonly pathStyle: 'posix' | 'windows';
			readonly paths: readonly string[];
	  }
	| {
			readonly kind: 'failed';
			/** `unreadable` names a file this window could not read, such as a dropped folder. */
			readonly reason: 'no-space' | 'too-large' | 'unavailable' | 'unreadable';
	  };

/** The image types a terminal's program can be handed as a paste. */
export type ProjectedTerminalPasteFileMediaType =
	| 'image/gif'
	| 'image/jpeg'
	| 'image/png'
	| 'image/webp';

export interface ProjectedTerminalTransport {
	close(): void;
	/** Declares whether projection payloads cross an external validation boundary. */
	readonly projectionBufferTrust: 'external' | 'local-host';
	send(command: ProjectedTerminalCommand): void;
	subscribe(listener: (value: unknown) => void, unavailable: () => void): () => void;
	/**
	 * Present where another Client can hold the terminal's input and size. Asks for both on this
	 * attachment at a person's request, or for the input alone on a view, which never sizes its
	 * terminal; a granted request arrives as the next capability revision before this settles, and no
	 * renderer command can make the request.
	 */
	takeControl?: (() => Promise<ProjectedTerminalTakeControlOutcome>) | undefined;
	/**
	 * Present where taking the terminal's input and size can wait for room on its machine. Hears each
	 * request this attachment made by itself, as its terminal took the focus, that came back `busy`.
	 */
	subscribeControlBusy?: ((listener: () => void) => () => void) | undefined;
	/**
	 * Present where the Server can store files on the machine the terminal runs on. Carries `files`
	 * there one chunk at a time, behind any transfer before it, and settles with where they went;
	 * files over the bound of one paste in total send nothing.
	 */
	transferFiles?: ((files: readonly File[]) => Promise<ProjectedTerminalFileTransfer>) | undefined;
	/**
	 * Present where the Server can hand a file `transferFiles` stored to the terminal's program as
	 * a kitty paste event, in order behind the input before it. Settles `false` when nothing reached
	 * the program, so the paste can go another way.
	 */
	pasteFile?:
		| ((path: string, mediaType: ProjectedTerminalPasteFileMediaType) => Promise<boolean>)
		| undefined;
	/**
	 * Present where the Server can have the terminal's Host check a paste. Pastes `text`, in order
	 * behind the input before it, only while the program there has bracketed paste on as its Host
	 * knows it, so the text arrives as one paste or not at all. Settles `false` when nothing was
	 * typed, which the caller then says.
	 */
	pasteBracketed?: ((text: string) => Promise<boolean>) | undefined;
}

export interface TerminalProjection {
	readonly bootstrap: ProjectedAttachmentBootstrap;
	readonly transport: ProjectedTerminalTransport;
}

export interface TerminalProjectionRequest {
	readonly result: Promise<TerminalProjection>;
	release(): void;
}

export interface TerminalProjectionClient {
	dispose(): void;
	open(
		presentationId: TerminalPresentationId,
		geometry: TerminalGeometry,
	): TerminalProjectionRequest;
	/**
	 * Present where a terminal can be shown inside another view. Opens a view of the terminal at the
	 * size its controller gave it, which never sizes it and takes no control on opening; with
	 * `takesInput`, its transport can take the terminal's input at the person's request.
	 */
	view?(presentationId: TerminalPresentationId, takesInput: boolean): TerminalProjectionRequest;
}
