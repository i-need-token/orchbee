import { z } from 'zod';
import {
	ONE_WEB_CONTENT_ADDRESS,
	WorkbenchDirectoryPathSchema,
	WorkbenchFileContentEditorSchema,
	WorkbenchLabelSchema,
	WorkbenchPlacementSchema,
	WorkbenchPresentationSchema,
	WorkbenchProcessesViewSchema,
	WorkbenchSplitRatioSchema,
	WorkbenchWebContentFileUrlSchema,
	WorkbenchWebContentUrlSchema,
	namesOneWebContentAddress,
} from './workbench-semantic-contract';

export const WORKBENCH_MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES = 1024 * 1024;
const WorkbenchLayoutPresentationSchema = z
	.strictObject({
		label: WorkbenchLabelSchema,
		customLabel: WorkbenchPresentationSchema.unwrap().shape.customLabel,
	})
	.readonly();
type WorkbenchLayoutPresentation = z.infer<typeof WorkbenchLayoutPresentationSchema>;
/**
 * A Panel holding a file, sent only to a Server that lists `workbench-areas`. Without `editor`, the
 * File Bar's editors show the file as opening it from the File Bar does.
 */
const WorkbenchLayoutFileSchema = z
	.strictObject({
		kind: z.literal('file'),
		path: WorkbenchDirectoryPathSchema,
		machine: WorkbenchPlacementSchema,
		label: WorkbenchLabelSchema,
		editor: WorkbenchFileContentEditorSchema.optional(),
	})
	.readonly();
/**
 * A Panel holding a page in the Default profile, blank without `url` or `fileUrl`, sent only to a
 * Server that lists `workbench-web-pages`, and with `fileUrl` `workbench-local-pages`.
 */
const WorkbenchLayoutWebSchema = z
	.strictObject({
		kind: z.literal('web'),
		url: WorkbenchWebContentUrlSchema.optional(),
		fileUrl: WorkbenchWebContentFileUrlSchema.optional(),
		machine: WorkbenchPlacementSchema,
	})
	.refine(namesOneWebContentAddress, ONE_WEB_CONTENT_ADDRESS)
	.readonly();
/** A Panel holding the page of ports and processes, sent only to a Server that lists `workbench-processes`. */
const WorkbenchLayoutProcessesSchema = z
	.strictObject({ kind: z.literal('processes'), view: WorkbenchProcessesViewSchema })
	.readonly();
/** A Panel holding the usage page, sent only to a Server that lists `workbench-usage`. */
const WorkbenchLayoutUsageSchema = z.strictObject({ kind: z.literal('usage') }).readonly();
type WorkbenchLayoutNode =
	| {
			readonly kind: 'panel';
			readonly primary: WorkbenchLayoutPresentation;
			readonly children: readonly WorkbenchLayoutPresentation[];
	  }
	| z.infer<typeof WorkbenchLayoutFileSchema>
	| z.infer<typeof WorkbenchLayoutWebSchema>
	| z.infer<typeof WorkbenchLayoutProcessesSchema>
	| z.infer<typeof WorkbenchLayoutUsageSchema>
	| {
			readonly kind: 'split';
			readonly orientation: 'horizontal' | 'vertical';
			readonly children: readonly [WorkbenchLayoutNode, WorkbenchLayoutNode];
	  };
const nodeSchema: z.ZodType<WorkbenchLayoutNode> = z.lazy(() =>
	z.discriminatedUnion('kind', [
		z
			.strictObject({
				kind: z.literal('panel'),
				primary: WorkbenchLayoutPresentationSchema,
				children: z.array(WorkbenchLayoutPresentationSchema).max(16).readonly(),
			})
			.readonly(),
		WorkbenchLayoutFileSchema,
		WorkbenchLayoutWebSchema,
		WorkbenchLayoutProcessesSchema,
		WorkbenchLayoutUsageSchema,
		z
			.strictObject({
				kind: z.literal('split'),
				orientation: z.enum(['horizontal', 'vertical']),
				children: z.tuple([nodeSchema, nodeSchema]).readonly(),
			})
			.readonly(),
	]),
);
/** A template holds at most 24 Panels, whatever their contents, 16 levels deep. */
export const WorkbenchLayoutTemplateSchema = nodeSchema.refine((root) => {
	let panels = 0;
	const walk = (node: WorkbenchLayoutNode, depth: number): boolean => {
		if (depth > 16) return false;
		if (node.kind !== 'split') {
			panels += 1;
			return panels <= 24;
		}
		return node.children.every((child) => walk(child, depth + 1));
	};
	return walk(root, 1);
}, 'Layout exceeds its Panel or depth limit');

/** One Tab of an Area of Tabs in a Workspace template, built as `tab.create-layout` builds one. */
const WorkbenchTemplateTabSchema = z
	.strictObject({
		label: WorkbenchLabelSchema,
		automaticLabel: z.boolean(),
		layout: WorkbenchLayoutTemplateSchema,
	})
	.readonly();
const WorkbenchTemplateTabsSchema = z.array(WorkbenchTemplateTabSchema).max(256).readonly();
type WorkbenchAreaTemplate =
	| { readonly kind: 'tabs'; readonly tabs: readonly z.infer<typeof WorkbenchTemplateTabSchema>[] }
	| { readonly kind: 'file-bar' }
	| {
			readonly kind: 'split';
			readonly orientation: 'horizontal' | 'vertical';
			readonly ratio?: number | undefined;
			readonly children: readonly [WorkbenchAreaTemplate, WorkbenchAreaTemplate];
	  };
const areaSchema: z.ZodType<WorkbenchAreaTemplate> = z.lazy(() =>
	z.discriminatedUnion('kind', [
		z.strictObject({ kind: z.literal('tabs'), tabs: WorkbenchTemplateTabsSchema }).readonly(),
		z.strictObject({ kind: z.literal('file-bar') }).readonly(),
		z
			.strictObject({
				kind: z.literal('split'),
				orientation: z.enum(['horizontal', 'vertical']),
				// The first child's share of the space both take; absent means half.
				ratio: WorkbenchSplitRatioSchema.optional(),
				children: z.tuple([areaSchema, areaSchema]).readonly(),
			})
			.readonly(),
	]),
);
const WorkbenchFloatingAreaTemplateSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('tabs'), tabs: WorkbenchTemplateTabsSchema }).readonly(),
	z
		.strictObject({
			kind: z.literal('file-bar'),
			// The layout edge it goes back to; absent means the right.
			side: z.enum(['left', 'right']).optional(),
		})
		.readonly(),
]);
/**
 * The Areas a Workspace template holds: the split tree and the floating Areas, oldest first. As in
 * a Workspace's layout, the File Bar appears exactly once, the tree holds an Area of Tabs, a
 * floating Area of Tabs or one beside another Area of Tabs in the tree holds a Tab, and it holds at
 * most 256 Areas, 16 levels deep.
 */
export const WorkbenchWorkspaceLayoutTemplateSchema = z
	.strictObject({
		floating: z.array(WorkbenchFloatingAreaTemplateSchema).max(256).readonly().optional(),
		root: areaSchema,
	})
	.readonly()
	.refine((layout) => {
		let areas = 0;
		let fileBars = 0;
		let tabAreas = 0;
		let emptyTabAreas = 0;
		const walk = (area: WorkbenchAreaTemplate, depth: number): boolean => {
			if (depth > 16) return false;
			if (area.kind === 'split') {
				return area.children.every((child) => walk(child, depth + 1));
			}
			areas += 1;
			if (area.kind === 'file-bar') {
				fileBars += 1;
				return true;
			}
			tabAreas += 1;
			if (area.tabs.length === 0) emptyTabAreas += 1;
			return true;
		};
		if (!walk(layout.root, 1)) return false;
		for (const area of layout.floating ?? []) {
			areas += 1;
			if (area.kind === 'file-bar') fileBars += 1;
			else if (area.tabs.length === 0) return false;
		}
		return (
			tabAreas > 0 && (tabAreas === 1 || emptyTabAreas === 0) && fileBars === 1 && areas <= 256
		);
	}, 'Workspace layout breaks its Area rules');
