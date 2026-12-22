import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState } from 'react';

import type {
	AgentPage,
	AgentPageChoice,
	AgentPageFormField,
	AgentPageStep,
} from '../../../../../../../../agent-conversation-model';

/** A field of a page's form as the person fills it in. */
export interface PageFormField {
	readonly key: string;
	/** How a step names it. */
	readonly at: AgentPageChoice;
	readonly field: AgentPageFormField;
	/**
	 * What its box holds. It stays empty where the Agent shows only a part of what it has, which would
	 * take the place of the whole if it went back.
	 */
	readonly text: string;
	/** Whether the Agent would not take the form for what is missing here. */
	readonly lacks: boolean;
	readonly change: (text: string) => void;
}

export interface PageForm {
	/** Which form it is; null for a page without one. */
	readonly name: string | null;
	readonly fields: readonly PageFormField[];
	/** Whether the person tried to go on, after which what is still lacking shows. */
	readonly tried: boolean;
	/**
	 * Which of the fields the Agent asks for on top of those the person handed in, as it may show only
	 * some of a long form's; -1 for none.
	 */
	readonly asked: number;
	/** The steps that give the Agent what the person changed; null while a field is lacking. */
	readonly fill: () => AgentPageStep[] | null;
}

/** What the person did with one form. */
interface Filled {
	readonly form: string;
	readonly tried: boolean;
	/** The fields they handed in last, by their keys; null for none yet. */
	readonly handed: ReadonlySet<string> | null;
	/** What they typed, by the key of its field. */
	readonly typed: ReadonlyMap<string, string>;
}

function untouched(form: string): Filled {
	return { form, handed: null, tried: false, typed: new Map() };
}

/** What the Agent is to hold in a field in place of what it has; null where that stays. */
function changed({ cut, text }: AgentPageFormField, box: string): string | null {
	if (cut && box.trim() === '') return null;
	return cut || box !== text ? box : null;
}

/**
 * The form of a page as the person fills it in, which goes to the Agent as a whole. What they typed
 * stays until the form makes way for another one, also while the Agent shows only some of its fields.
 * `shownTitle` is the page's title, also where the Agent shows it scrolled past that; the next of
 * several forms stands under the same one, with another note.
 */
export function usePageForm({ form, note, title }: AgentPage, shownTitle: string): PageForm {
	const name = `${shownTitle}\n${note ?? ''}`;
	const [last, setFilled] = useState(() => untouched(name));
	const filled = last.form === name ? last : untouched(name);
	if (filled !== last) setFilled(filled);
	const passed = new Map<string, number>();
	const fields = form.map((field): PageFormField => {
		const above = passed.get(field.label) ?? 0;
		passed.set(field.label, above + 1);
		const key = `${field.label}\n${String(above)}`;
		const text = filled.typed.get(key) ?? (field.cut ? '' : field.text);
		return {
			at: { above, text: field.label },
			change: (next) => setFilled((now) => ({ ...now, typed: new Map(now.typed).set(key, next) })),
			field,
			key,
			lacks: field.required && !field.cut && text.trim() === '',
			text,
		};
	});
	const fill = useMemoizedFn((): AgentPageStep[] | null => {
		const lacking = fields.some(({ lacks }) => lacks);
		const keys = new Set(fields.map(({ key }) => key));
		setFilled((now) => ({ ...now, handed: lacking ? now.handed : keys, tried: true }));
		if (lacking) return null;
		return fields.flatMap(({ at, field, text: box }): AgentPageStep[] => {
			const text = changed(field, box);
			return text === null ? [] : [{ field: at, kind: 'fill', page: title, text }];
		});
	});
	const { handed, tried } = filled;
	return {
		asked: fields.findIndex(
			({ field, key }) =>
				handed?.has(key) === false && field.required && !field.cut && field.text.trim() === '',
		),
		fields,
		fill,
		name: form.length === 0 ? null : name,
		tried,
	};
}
