//! Lossless compact identities, the form `target_syntax` accepts as a selector. They start with no
//! `@`: PowerShell reads an unquoted `@name` as splatting and drops it, so a printed handle would
//! not survive being typed back. Membership changes never alter printed handles.
pub(crate) fn stable(kind: &str, ids: &[&str]) -> Vec<String> {
    ids.iter().map(|id| compact(kind, id)).collect()
}

/// The handle a person types for the Panel with canonical ID `id`.
pub(crate) fn panel(id: &str) -> String {
    compact("panel", id)
}

/// The handle a person types for the Tab with canonical ID `id`.
pub(crate) fn tab(id: &str) -> String {
    compact("tab", id)
}

/// The handle a person types for the Workspace with canonical ID `id`.
pub(crate) fn workspace(id: &str) -> String {
    compact("workspace", id)
}

/// The handle a person types for the Project with canonical ID `id`.
pub(crate) fn project(id: &str) -> String {
    compact("project", id)
}

/// The handle a person types for the terminal with canonical ID `id`.
pub(crate) fn terminal(id: &str) -> String {
    compact("terminal", id)
}

/// The handle a person types for the Area with canonical ID `id`: an Area of Tabs by its Terminal
/// Context, or the File Bar by its own identity.
pub(crate) fn area(id: &str) -> String {
    compact("area", id)
}

/// The handle a person types for the Panel content with canonical ID `id`: a terminal content by its
/// main terminal's Presentation, or a file or page by its own identity.
pub(crate) fn content(id: &str) -> String {
    compact("content", id)
}

/// Whether every shell passes the name `name` on as one unquoted word, so a printed command can
/// name an Agent by it in place of a handle.
pub(crate) fn is_plain_name(name: &str) -> bool {
    name.starts_with(char::is_alphanumeric)
        && name
            .chars()
            .all(|letter| letter.is_alphanumeric() || matches!(letter, '-' | '_' | '.'))
}

fn compact(kind: &str, id: &str) -> String {
    format!("{kind}:0x{}", id.trim_start_matches('0'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_are_independent_of_peers_and_preserve_all_significant_digits() {
        let ids = [
            format!("{:032x}", 1),
            format!("{:032x}", 0x91),
            format!("{:032x}", u128::MAX),
        ];
        for kind in [
            "project",
            "workspace",
            "tab",
            "panel",
            "terminal",
            "area",
            "content",
        ] {
            let together = stable(kind, &ids.iter().map(String::as_str).collect::<Vec<_>>());
            for (index, id) in ids.iter().enumerate() {
                assert_eq!(together[index], stable(kind, &[id])[0]);
            }
            assert_eq!(together[0], format!("{kind}:0x1"));
            assert_eq!(together[1], format!("{kind}:0x91"));
            assert_eq!(together[2], format!("{kind}:0x{}", "f".repeat(32)));
        }
    }
}
