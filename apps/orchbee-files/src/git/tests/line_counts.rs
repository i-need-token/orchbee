//! Line counts are Git's own for each group, so a file staged and then changed again counts each
//! change once, under the path the status lists; what Git counts no lines of has no count.

use super::{
    super::{
        line_counts::{LineCount, count},
        status::{ENTRY_LIMIT, status},
    },
    fixture::Fixture,
};

#[test]
fn each_group_counts_its_own_changes_and_leaves_out_what_git_does_not_count() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let found = fixture.found("repo");
    let counts = |limit, staged| {
        let snapshot = status(&found, limit, &fixture.limits(), &fixture.output).unwrap();
        count(
            &found,
            Some(&snapshot),
            staged,
            &fixture.limits(),
            &fixture.output,
        )
        .unwrap()
        .into_iter()
        .map(
            |LineCount {
                 path,
                 insertions,
                 deletions,
             }| (path, insertions, deletions),
        )
        .collect::<Vec<_>>()
    };
    let expected = |rows: &[(&str, u64, u64)]| {
        rows.iter()
            .map(|(path, insertions, deletions)| {
                (
                    fixture.path(&format!("repo/{path}")),
                    *insertions,
                    *deletions,
                )
            })
            .collect::<Vec<_>>()
    };

    for (name, content) in [
        ("both", "1\n2\n3\n"),
        ("conflict", "base\n"),
        ("moved", "1\n2\n3\n4\n5\n6\n7\n8\n"),
        ("picture", "\0before"),
    ] {
        fixture.write(&format!("repo/{name}"), content);
    }
    fixture.git("repo", &["add", "."]);
    fixture.git("repo", &["commit", "-q", "-m", "seed"]);
    fixture.git("repo", &["checkout", "-q", "-b", "side"]);
    fixture.write("repo/conflict", "side\n");
    fixture.git("repo", &["commit", "-q", "-am", "side"]);
    fixture.git("repo", &["checkout", "-q", "main"]);
    fixture.write("repo/conflict", "main\n");
    fixture.git("repo", &["commit", "-q", "-am", "main"]);
    let merged = fixture.run("repo", &["merge", "-q", "side"]);
    assert!(!merged.status.unwrap().success());

    fixture.write("repo/both", "1\n2\n3\n4\n5\n");
    fixture.git("repo", &["mv", "moved", "moved é"]);
    fixture.write("repo/moved é", "1\n2\n3\n4\n5\n6\n7\n");
    fixture.git("repo", &["add", "both", "moved é"]);
    fixture.write("repo/both", "2\n3\n4\n5\n");
    fixture.write("repo/picture", "\0after");
    fixture.write("repo/folder/new", "one\ntwo");
    fixture.write("repo/new picture", "\0new");

    assert_eq!(
        counts(ENTRY_LIMIT, true),
        expected(&[("both", 2, 0), ("moved é", 0, 1)])
    );
    assert_eq!(
        counts(ENTRY_LIMIT, false),
        expected(&[("both", 0, 1), ("folder/new", 2, 0)])
    );
    // A status cut short names no group whole, so none of it is counted.
    assert_eq!(counts(1, false), []);

    // Nor is any of a group past the bound, untracked files included.
    for file in 0..1000 {
        fixture.write(&format!("repo/many/{file}"), "one\n");
    }
    assert_eq!(counts(ENTRY_LIMIT, false), []);
    assert_eq!(counts(ENTRY_LIMIT, true).len(), 2);
}
