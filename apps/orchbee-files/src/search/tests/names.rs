//! Explorer find's names: what a glob finds in a file list, and its pages.

use orchbee_files_protocol::SearchNameKind;

use super::super::{
    file_list::FileList,
    js,
    names::{self, Query},
};
use crate::scope::path::NativePath;

const ROOT: &str = if cfg!(windows) { r"C:\work" } else { "/work" };

fn list() -> FileList {
    let mut list = FileList::new(&[NativePath::parse(ROOT).unwrap()]);
    for path in ["src/Main.ts", "src/deep/domain/a.ts", "docs/main/readme.md"] {
        let path = if cfg!(windows) {
            path.replace('/', "\\")
        } else {
            path.to_owned()
        };
        assert!(list.push(0, &js::units(&path)));
    }
    list
}

/// A page of what `glob` finds, below the root with segments separated by `/`, and whether more
/// match.
fn find(kind: SearchNameKind, glob: &str, skip: usize, maximum: usize) -> (Vec<String>, bool) {
    let query = Query {
        kind,
        glob,
        skip,
        maximum,
    };
    let found = names::find(&list(), &query, || false).unwrap();
    let paths = found.paths.iter();
    (
        paths
            .map(|path| path.as_str()[ROOT.len() + 1..].replace('\\', "/"))
            .collect(),
        found.limit_hit,
    )
}

#[test]
fn a_glob_finds_files_at_any_depth_and_directories_by_name_whatever_the_case() {
    let all = |kind, glob| find(kind, glob, 0, 512).0;
    assert_eq!(all(SearchNameKind::File, "*main*"), ["src/Main.ts"]);
    assert_eq!(
        all(SearchNameKind::Directory, "*main*"),
        ["src/deep/domain", "docs/main"]
    );
    // A glob with a separator names files below directories, and no directory.
    assert_eq!(all(SearchNameKind::File, "*src/m*"), ["src/Main.ts"]);
    assert!(all(SearchNameKind::Directory, "*src/d*").is_empty());
}

#[test]
fn pages_return_each_name_once() {
    let page = |skip| find(SearchNameKind::Directory, "*", skip, 2);
    let names = |names: &[&str]| names.iter().map(|name| (*name).to_owned()).collect();
    assert_eq!(page(0), (names(&["src", "src/deep/domain"]), true));
    assert_eq!(page(2), (names(&["src/deep", "docs/main"]), true));
    assert_eq!(page(4), (names(&["docs"]), false));
}
