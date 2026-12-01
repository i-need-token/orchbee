import type { ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';

/**
 * A region that owns keys while focus is inside it. From narrowest to widest: a picker, a code
 * editor, a tree or list widget, the file overlay and the File Bar; the terminal and the window keep
 * their own owners. Every kind but a picker admits `Mod+K` sequences.
 */
export type WorkbenchKeyboardScope =
	| {
			readonly kind: 'code-editor';
			/** The Action scope the scope's bindings resolve in; the Workbench's when absent. */
			readonly actionScope?: ActionScope | undefined;
			/**
			 * Whether an element inside the scope's is an editor's, where editors stand among other things,
			 * such as the headers of a list of diffs, whose keys are the wider scopes'; every one is when
			 * absent.
			 */
			readonly contains?: ((element: Node) => boolean) | undefined;
			/**
			 * Whether the editor's text has the keys now, rather than one of its widgets such as its
			 * find box. A binding for the editor's text applies only while this says so, and never in
			 * an editor that cannot say.
			 */
			readonly hasTextFocus?: (() => boolean) | undefined;
			/**
			 * The chords the editor binds itself. While focus is inside it they go to the editor, which
			 * no wider binding takes from it; `Mod+K` and a sequence's second step stay with the window.
			 */
			readonly yields: readonly KeyboardShortcutChord[];
	  }
	| {
			readonly kind: 'widget';
			readonly actionScope?: ActionScope | undefined;
			/**
			 * The input that names the tabs a list of them selects, for the Action of a wider binding that
			 * acts on such tabs; undefined leaves the Action its binding's own input.
			 */
			readonly listedTabs?: (() => unknown) | undefined;
			/** Shows the hover of the row a list has focused and gives it the keys; absent elsewhere. */
			readonly showHover?: (() => void) | undefined;
			/**
			 * The widget's name in the shortcut catalog, such as `explorer`: the bindings declared with
			 * the scope `widget:explorer` apply while focus is on it, but not in a text field inside it.
			 */
			readonly widget: string;
			/**
			 * The chords the widget handles itself, as a `VirtualTree` registers its list keys: after
			 * the widget's own bindings, they go to the widget, which no wider binding takes from it.
			 */
			readonly yields?: readonly KeyboardShortcutChord[] | undefined;
	  }
	| {
			/**
			 * The overlay counts as inside the File Bar, so File Bar bindings apply there too. A
			 * picker, `quick-input`, registers while it is open and is the narrowest scope there is.
			 */
			readonly kind: 'file-bar' | 'file-overlay' | 'quick-input';
			readonly actionScope?: ActionScope | undefined;
			/**
			 * The chords that what the element holds handles itself, as the Search view has keys of its own:
			 * they go to it, its text fields included, which no binding of the region or wider takes from it.
			 */
			readonly yields?: readonly KeyboardShortcutChord[] | undefined;
	  };

/** What holds a scope's element, as a React ref does; it is read at each key press. */
interface WorkbenchKeyboardScopeHolder {
	readonly current: Element | null;
}

interface WorkbenchKeyboardScopeRegistration {
	readonly holder: WorkbenchKeyboardScopeHolder;
	readonly scope: WorkbenchKeyboardScope;
}

interface WorkbenchKeyboardScopeEntry {
	readonly element: Element;
	readonly scope: WorkbenchKeyboardScope;
}

/** Which rendered elements own keys, so the Workbench listener can find the scopes around focus. */
export class WorkbenchKeyboardScopeRegistry {
	readonly #registrations = new Set<WorkbenchKeyboardScopeRegistration>();

	/** Registers the element `holder` holds, whenever it holds one, as `scope` until disposed. */
	register(holder: WorkbenchKeyboardScopeHolder, scope: WorkbenchKeyboardScope): () => void {
		const registration = { holder, scope };
		this.#registrations.add(registration);
		return () => {
			this.#registrations.delete(registration);
		};
	}

	/** The registered scopes whose element contains `target`, narrowest first. */
	scopesAt(target: EventTarget | null): readonly WorkbenchKeyboardScopeEntry[] {
		if (this.#registrations.size === 0 || !(target instanceof Node)) return [];
		const entries: WorkbenchKeyboardScopeEntry[] = [];
		for (const { holder, scope } of this.#registrations) {
			const element = holder.current;
			if (element?.contains(target) === true) entries.push({ element, scope });
		}
		return entries.sort(narrowestFirst);
	}
}

/** Every entry contains the same target, so of two different elements one contains the other. */
function narrowestFirst(
	left: WorkbenchKeyboardScopeEntry,
	right: WorkbenchKeyboardScopeEntry,
): number {
	if (left.element === right.element) return 0;
	return left.element.contains(right.element) ? 1 : -1;
}
