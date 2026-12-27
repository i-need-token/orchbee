import type { LiveInterfaceModels } from './live-interface-contract';

type ListedModel = LiveInterfaceModels['choices'][number];

/** One of a family's models, with the effort its name ends with; `default` for one that names none. */
interface FamilyModel {
	readonly effort: string;
	readonly model: ListedModel;
}

/** A model of the Agent's list with those that differ from it only by how hard they think. */
export interface ModelFamily {
	readonly name: string;
	/** From the least effort to the most, after the one that names none. */
	readonly models: readonly FamilyModel[];
}

/** The efforts a custom model's name can end with, as `grok-4.5:high`, from least to most. */
const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

function withEffort(label: string): { readonly effort: string; readonly name: string } {
	const at = label.lastIndexOf(':');
	const effort = label.slice(at + 1).toLowerCase();
	return at > 0 && EFFORTS.includes(effort)
		? { effort, name: label.slice(0, at) }
		: { effort: 'default', name: label };
}

/**
 * The models of the Agent's list, those that differ only by the effort their names end with as one, in
 * the order of the list.
 */
export function modelFamilies(models: readonly ListedModel[]): readonly ModelFamily[] {
	const found = new Map<string, FamilyModel[]>();
	for (const model of models) {
		const { effort, name } = withEffort(model.label);
		const family = found.get(name);
		if (family === undefined) found.set(name, [{ effort, model }]);
		else if (family.every((one) => one.effort !== effort)) family.push({ effort, model });
	}
	return [...found].map(([name, family]) => ({
		models: family.sort(
			(one, other) => EFFORTS.indexOf(one.effort) - EFFORTS.indexOf(other.effort),
		),
		name: family.length > 1 ? name : (family[0]?.model.label ?? name),
	}));
}
