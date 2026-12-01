import { z } from 'zod';

const EXPLORER_SECTIONS_STORAGE_KEY = 'orchbee:file-bar:explorer-sections:v1';
/** No column is this tall; a larger stored height is not one the person dragged. */
const MAXIMUM_SECTION_SIZE = 10_000;

/** A height the person dragged, or null for the section's own. */
const SectionSizeSchema = z.number().int().min(0).max(MAXIMUM_SECTION_SIZE).nullable();

const StoredExplorerSectionsSchema = z.strictObject({
	foldersCollapsed: z.boolean(),
	openEditorsCollapsed: z.boolean(),
	openEditorsSize: SectionSizeSchema,
	openEditorsVisible: z.boolean(),
	timelineCollapsed: z.boolean(),
	timelineSize: SectionSizeSchema,
	timelineVisible: z.boolean(),
});

/** Which sections the Explorer shows and how they share it, whichever Workspace it shows. */
export type ExplorerSectionsState = z.output<typeof StoredExplorerSectionsSchema>;

export type ExplorerSectionsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** VS Code starts with its open editors hidden and its timeline collapsed. */
const DEFAULT_EXPLORER_SECTIONS: ExplorerSectionsState = {
	foldersCollapsed: false,
	openEditorsCollapsed: false,
	openEditorsSize: null,
	openEditorsVisible: false,
	timelineCollapsed: true,
	timelineSize: null,
	timelineVisible: true,
};

/** The sections as this device last left them, or the defaults when there is nothing it can trust. */
export function readExplorerSections(
	storage: ExplorerSectionsStorage | undefined,
): ExplorerSectionsState {
	if (storage === undefined) return DEFAULT_EXPLORER_SECTIONS;
	try {
		const serializedValue = storage.getItem(EXPLORER_SECTIONS_STORAGE_KEY);
		if (serializedValue === null) return DEFAULT_EXPLORER_SECTIONS;
		const result = StoredExplorerSectionsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : DEFAULT_EXPLORER_SECTIONS;
	} catch {
		return DEFAULT_EXPLORER_SECTIONS;
	}
}

/** Keeps the sections as the person left them. */
export function writeExplorerSections(
	storage: ExplorerSectionsStorage | undefined,
	sections: ExplorerSectionsState,
): void {
	if (storage === undefined) return;
	const result = StoredExplorerSectionsSchema.safeParse(sections);
	if (!result.success) return;
	try {
		storage.setItem(EXPLORER_SECTIONS_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout memory is best effort and must not block the interface.
	}
}
