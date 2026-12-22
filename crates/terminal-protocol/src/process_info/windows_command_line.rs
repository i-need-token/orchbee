//! Splits a Windows process's own command line by the rules of `CommandLineToArgvW`, which
//! programs there read it by, so a reader on any system sees the same arguments.

/// The arguments of a Windows command line, or `None` for a blank one, for which the system
/// function answers with the calling program instead.
///
/// The program comes first and takes no escapes: a quoted one ends at the next quote, any other at
/// the first space or control character. After it, spaces and tabs outside quotes separate
/// arguments. A run of backslashes is literal unless a quote follows, when each pair writes one and
/// a remaining one makes that quote literal. In a run of quotes, every third is literal.
pub(super) fn split_windows_command_line(line: &str) -> Option<Vec<String>> {
    if line.trim().is_empty() {
        return None;
    }
    let (program, mut rest) = match line.strip_prefix('"') {
        Some(quoted) => quoted.split_once('"').unwrap_or((quoted, "")),
        None => line.split_at(line.find(|c| c <= ' ').unwrap_or(line.len())),
    };
    // The one character that ended an unquoted program separates it whatever it is.
    if !line.starts_with('"') {
        rest = rest.get(1..).unwrap_or("");
    }
    let mut arguments = vec![program.to_owned()];
    let mut characters = rest.trim_start_matches([' ', '\t']).chars().peekable();
    while characters.peek().is_some() {
        let mut argument = String::new();
        let mut quoted = false;
        while let Some(character) = characters.next() {
            match character {
                ' ' | '\t' if !quoted => break,
                '\\' => {
                    let mut backslashes = 1;
                    while characters.next_if_eq(&'\\').is_some() {
                        backslashes += 1;
                    }
                    if characters.peek() == Some(&'"') {
                        argument.extend(std::iter::repeat_n('\\', backslashes / 2));
                        if backslashes % 2 == 1 {
                            characters.next();
                            argument.push('"');
                        }
                    } else {
                        argument.extend(std::iter::repeat_n('\\', backslashes));
                    }
                }
                '"' => {
                    let mut quotes = usize::from(quoted) + 1;
                    while characters.next_if_eq(&'"').is_some() {
                        quotes += 1;
                    }
                    argument.extend(std::iter::repeat_n('"', quotes / 3));
                    quoted = quotes % 3 == 1;
                }
                other => argument.push(other),
            }
        }
        arguments.push(argument);
        while characters.next_if(|c| matches!(c, ' ' | '\t')).is_some() {}
    }
    Some(arguments)
}
