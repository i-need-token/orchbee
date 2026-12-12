import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import type {
	ProjectedAttachmentBootstrap,
	ProjectedTerminalCommand,
	TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

/**
 * `refused` means the request was turned down or never left; `unknown` means it may have taken
 * effect, so repeating it is the way to be sure.
 */
export type ProjectedTerminalTakeControlOutcome = 'acquired' | 'refused' | 'unknown';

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

export interface ProjectedTerminalTransport {
	close(): void;
	/** Declares whether projection payloads cross an external validation boundary. */
	readonly projectionBufferTrust: 'external' | 'local-host';
	send(command: ProjectedTerminalCommand): void;
	subscribe(listener: (value: unknown) => void, unavailable: () => void): () => void;
	/**
	 * Present where another Client can hold the terminal's input and size. Asks for both on this
	 * attachment at a person's request; a granted request arrives as the next capability revision
	 * before this settles, and no renderer command can make the request.
	 */
	takeControl?: (() => Promise<ProjectedTerminalTakeControlOutcome>) | undefined;
	/**
	 * Present where the Server can store files on the machine the terminal runs on. Carries `files`
	 * there one chunk at a time, behind any transfer before it, and settles with where they went;
	 * files over the bound of one paste in total send nothing.
	 */
	transferFiles?: ((files: readonly File[]) => Promise<ProjectedTerminalFileTransfer>) | undefined;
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
}
