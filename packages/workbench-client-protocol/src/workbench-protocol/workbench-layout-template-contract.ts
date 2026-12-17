import { z } from 'zod';
import {
	WorkbenchDirectoryPathSchema,
	WorkbenchFileContentEditorSchema,
	WorkbenchLabelSchema,
	WorkbenchPlacementSchema,
	WorkbenchPresentationSchema,
	WorkbenchWebContentUrlSchema,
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
 * A Panel holding a page in the Default profile, blank without `url`, sent only to a Server that
 * lists `workbench-web-pages`.
 */
const WorkbenchLayoutWebSchema = z
	.strictObject({
		kind: z.literal('web'),
		url: WorkbenchWebContentUrlSchema.optional(),
		machine: WorkbenchPlacementSchema,
	})
	.readonly();
type WorkbenchLayoutNode =
	| {
			readonly kind: 'panel';
			readonly primary: WorkbenchLayoutPresentation;
			readonly children: readonly WorkbenchLayoutPresentation[];
	  }
	| z.infer<typeof WorkbenchLayoutFileSchema>
	| z.infer<typeof WorkbenchLayoutWebSchema>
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
