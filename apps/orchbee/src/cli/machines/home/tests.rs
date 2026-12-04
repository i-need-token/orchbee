use super::*;

/// A `~` path names a folder under the other machine's home in that machine's own path grammar,
/// whatever this computer's is: POSIX separates with `/` only and reads no `~\`, Windows takes
/// either separator.
#[test]
fn a_home_path_resolves_in_its_machines_grammar() {
    let posix = WorkbenchDirectoryPath::parse("/Users/person").unwrap();
    let windows = WorkbenchDirectoryPath::parse(r"C:\Users\person").unwrap();
    for (home, operand, expected) in [
        (&posix, "~", Some("/Users/person")),
        (&posix, "~/code/../repo", Some("/Users/person/repo")),
        (&posix, r"~\repo", None),
        (&windows, "~", Some(r"C:\Users\person")),
        (&windows, "~/code/repo", Some(r"C:\Users\person\code\repo")),
        (&windows, r"~\repo", Some(r"C:\Users\person\repo")),
    ] {
        assert_eq!(
            under(home, operand)
                .as_ref()
                .map(WorkbenchDirectoryPath::as_str),
            expected,
            "{home:?} {operand}"
        );
    }
}
