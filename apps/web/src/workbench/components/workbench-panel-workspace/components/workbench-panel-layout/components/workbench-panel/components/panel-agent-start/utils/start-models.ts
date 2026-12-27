import type { StartOptionsRead } from '../hooks/useStartOptions';

/** A model as an Agent lists it for a start, once for each effort it can think with. */
export type StartModel = NonNullable<
	Extract<StartOptionsRead, { readonly kind: 'read' }>['options']['models']
>[number];

/** How hard a model can think, `default` being the effort of one listed without any. */
type StartEffort = NonNullable<StartModel['effort']> | 'default';

/** A model as the person chooses it, with the efforts it can think with beside it. */
interface StartModelFamily {
	/** Tells it from the other families. */
	readonly id: string;
	readonly name: string;
	/** In the order the Agent lists them. */
	readonly models: readonly [StartModel, ...StartModel[]];
}

const EFFORTS: readonly StartEffort[] = [
	'default',
	'none',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
];

/** The effort a model is listed at. */
export function startEffort({ effort }: StartModel): StartEffort {
	return effort ?? 'default';
}

/**
 * The models an Agent lists, those that differ only by how hard they think as one, in the order of
 * the Agent's list.
 */
export function startModelFamilies(models: readonly StartModel[]): readonly StartModelFamily[] {
	const found = new Map<string, StartModelFamily>();
	for (const model of models) {
		const id = `family:${model.family}`;
		const family = found.get(id);
		if (family === undefined) found.set(id, { id, models: [model], name: model.label });
		else if (family.models.some(({ effort }) => effort === model.effort)) {
			const own = `model:${model.id}`;
			found.set(own, { id: own, models: [model], name: model.label });
		} else {
			found.set(id, { ...family, models: [...family.models, model], name: model.family });
		}
	}
	return [...found.values()];
}

/** The efforts `family` can think with, from least to most; none where there is no choice of them. */
export function familyEfforts({ models }: StartModelFamily): readonly StartEffort[] {
	if (models.length < 2) return [];
	return EFFORTS.filter((one) => models.some((model) => startEffort(model) === one));
}

/**
 * The model of `family` that thinks as hard as `effort` says, or where it has none that does, as the
 * Agent is set to, as the model does by itself, or in the middle.
 */
export function familyModel({ models }: StartModelFamily, effort: string | null): StartModel {
	const at = (wanted: string | null): StartModel | undefined =>
		models.find((model) => startEffort(model) === wanted);
	return (
		at(effort) ??
		models.find((model) => model.default) ??
		at('default') ??
		at('medium') ??
		models[0]
	);
}
