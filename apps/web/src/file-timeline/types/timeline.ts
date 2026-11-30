import type { MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { FileChangeSide, FileOverlayOpenFile } from '../../file-overlay';
import type { FileResource } from '../../file-session';

/** What a timeline is of: a file or folder, a text no file holds, or the whole Workspace. */
export type TimelineTarget =
	| { readonly directory: boolean; readonly kind: 'file'; readonly resource: FileResource }
	| { readonly kind: 'unsaved'; readonly name: string }
	| { readonly kind: 'workspace' };

/**
 * What the overlay's active tab is of, which an unpinned timeline follows: a file, a text no file
 * holds, a list of changes, which keeps the timeline it was opened from, or nothing.
 */
export type TimelineFollowing =
	| { readonly kind: 'file'; readonly resource: FileResource }
	| { readonly kind: 'keep' }
	| { readonly kind: 'none' }
	| { readonly kind: 'unsaved'; readonly name: string };

/** What a click on an item opens, as the overlay's open Action takes it. */
export type TimelineOpenInput = Parameters<FileOverlayOpenFile>[0];

/** A command of an item: an Action, its input, and the title its row in a menu shows. */
export interface TimelineCommand {
	readonly actionId: string;
	readonly input: unknown;
	readonly label: string;
}

/** A command that an item's row shows as a button. */
export interface TimelineInlineCommand extends TimelineCommand {
	readonly icon: ProductIconName;
}

export type TimelineRunCommand = (command: TimelineCommand) => void;

/** One entry of a source's timeline, titled for the window's locale. */
export interface TimelineItem {
	readonly description: string | null;
	readonly icon: ProductIconName;
	/** Unique among the source's items for a target, and constant. */
	readonly id: string;
	/** The commands that the item's row shows as buttons. */
	readonly inline: () => readonly TimelineInlineCommand[];
	readonly label: string;
	/**
	 * The item's context menu, group by group in VS Code's order; with the selection when the menu is
	 * for several items, which only the commands for several take.
	 */
	readonly menu: (
		selection: readonly TimelineItem[] | null,
	) => readonly (readonly TimelineCommand[])[];
	/** What a click opens; null for nothing. */
	readonly open: (options: {
		readonly focus: boolean;
		readonly preview: boolean;
	}) => TimelineOpenInput | null;
	/** How the item is renamed in its row; null for an item that cannot be. */
	readonly rename: { readonly apply: (label: string) => void; readonly value: string } | null;
	/** The item's version of its file, which Compare Selected compares; null without one. */
	readonly side: FileChangeSide | null;
	readonly timestamp: number;
	/** What the item's hover says; `run` runs a command it offers. */
	readonly tooltip: (run: TimelineRunCommand) => ReactNode;
}

/** A part of a source's timeline, newest first, and how the part after it loads; null at the end. */
export interface TimelinePage {
	readonly items: readonly TimelineItem[];
	readonly next: TimelineLoad | null;
}

/** Loads up to a number of items. */
export type TimelineLoad = (limit: number, signal: AbortSignal) => Promise<TimelinePage>;

/** What changed in a source: whether it provides timelines, or the items of a file or of all. */
export type TimelineChange =
	| { readonly kind: 'availability' }
	| { readonly kind: 'items'; readonly resource: FileResource | null };

/** A provider of timelines, as VS Code's timeline providers are. */
export interface TimelineSource {
	/** Whether it provides timelines now, which shows it in the filter. */
	readonly available: () => boolean;
	readonly id: string;
	/** Loads a target's first items; null for a target it provides none for. */
	readonly load: (target: TimelineTarget) => TimelineLoad | null;
	readonly subscribe: (listener: (change: TimelineChange) => void) => () => void;
	readonly title: MessageDescriptor;
	/** Whether it provides the timeline of a whole Workspace. */
	readonly workspace: boolean;
}
