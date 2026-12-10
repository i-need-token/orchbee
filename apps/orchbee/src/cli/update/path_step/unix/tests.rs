//! Whether a `PATH` value names `~/.local/bin`; the link rule itself is the local runtime's.
use super::*;

#[test]
fn path_names_the_folder_only_as_a_whole_entry() {
    let folder = Path::new("/home/a/.local/bin");
    for path in [
        "/home/a/.local/bin",
        "/usr/bin:/home/a/.local/bin/",
        "/home/a/.local/bin//:/usr/bin",
    ] {
        assert!(names_folder(Some(OsStr::new(path)), folder), "{path}");
    }
    for path in [
        "",
        "/usr/bin",
        "/home/a/.local/bin/x:/usr/bin",
        "~/.local/bin",
        "/home/a/.local",
    ] {
        assert!(!names_folder(Some(OsStr::new(path)), folder), "{path}");
    }
    assert!(!names_folder(None, folder));
}
