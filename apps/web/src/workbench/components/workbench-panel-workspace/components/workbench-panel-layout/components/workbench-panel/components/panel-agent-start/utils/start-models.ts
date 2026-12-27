import type { StartOptionsRead } from '../hooks/useStartOptions';

/** A model as an Agent lists it for a start, once for each effort it can think with. */
export type StartModel = NonNullable<
	Extract<StartOptionsRead, { readonly kind: 'read' }>['options']['models']
>[number];

/** How hard a model can think. */
type StartEffort = NonNullable<StartModel['effort']>;

/** A model as the person chooses it, with the efforts it can think with beside it. */
interface StartModelFamily {
	/** Tells it from the other families. */
	readonly id: string;
	readonly name: string;
	/** The one the Agent lists first of it. */
	readonly first: StartModel;
	readonly models: readonly StartModel[];
}

const EFFORTS: readonly StartEffort[] = [
	'none',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
];

/**
 * The models an Agent lists, those that differ only by how hard they think as one, in the order of
 * the Agent's list.
 */
export function startModelFamilies(models: readonly StartModel[]): readonly StartModelFamily[] {
	const found = new Map<string, StartModelFamily>();
	for (const model of models) {
		const id = `family:${model.family}`;
		const family = model.effort === null ? undefined : found.get(id);
		if (family === undefined) {
			const alone = model.effort === null || found.has(id);
			found.set(alone ? `model:${model.id}` : id, {
				first: model,
				id: alone ? `model:${model.id}` : id,
				models: [model],
				name: model.label,
			});
		} else if (family.models.some(({ effort }) => effort === model.effort)) {
			const own = `model:${model.id}`;
			found.set(own, { first: model, id: own, models: [model], name: model.label });
		} else {
			found.set(id, { ...family, models: [...family.models, model], name: model.family });
		}
	}
	return [...found.values()];
}

/** The efforts `family` can think with, from least to most; none where there is no choice of them. */
export function familyEfforts({ models }: StartModelFamily): readonly StartEffort[] {
	if (models.length < 2) return [];
	return EFFORTS.filter((one) => models.some(({ effort }) => effort === one));
}

/**
 * The model of `family` that thinks as hard as `effort` says, or where it has none that does, as the
 * Agent is set to or lists it first.
 */
export function familyModel(family: StartModelFamily, effort: string | null): StartModel {
	return (
		family.models.find((model) => effort !== null && model.effort === effort) ??
		family.models.find((model) => model.default) ??
		family.first
	);
}
