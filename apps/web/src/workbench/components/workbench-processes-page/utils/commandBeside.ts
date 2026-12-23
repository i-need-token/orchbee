/** What ends a program's name where a command line goes on with it. */
const NAME_END = /^(?:\.exe)?(?:"?\s|$)/iu;

/**
 * A command as a row writes it after its program: without the program's name where the command begins
 * with it, which the row says already.
 */
export function commandBeside(program: string, command: string): string {
	const typed = command.trim();
	if (!typed.toLocaleLowerCase().startsWith(program.toLocaleLowerCase())) return typed;
	const rest = typed.slice(program.length);
	return NAME_END.test(rest) ? rest.replace(/^(?:\.exe)?"?\s*/iu, '') : typed;
}
