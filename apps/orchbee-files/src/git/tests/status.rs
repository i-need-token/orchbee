//! Status reads every kind of change a repository can hold, in Git's order, counts each in the
//! group VS Code shows it in, and stops at its entry limit. It reads the submodules declared beside
//! it and where an upstream ahead of the branch is, and answers for no repository but the working
//! tree's own.

use super::{
    super::{
        errors::GitErrorCode,
        porcelain::EntryKind,
        status::{Counts, status},
    },
    fixture::Fixture,
};
use orchbee_files_protocol::RepositoryOperation;

#[test]
fn status_reads_each_kind_of_change_and_counts_it_in_its_group() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let found = fixture.found("repo");
    let read = |limit| status(&found, limit, &fixture.limits(), &fixture.output);

    let unborn = read(100).unwrap();
    assert!(unborn.head.unborn && unborn.head.commit.is_none());
    assert_eq!(unborn.head.branch.as_deref(), Some("main"));

    for name in [
        "modified", "staged", "both", "deleted", "removed", "moved", "conflict",
    ] {
        fixture.write(&format!("repo/{name}"), name);
    }
    fixture.git("repo", &["add", "."]);
    fixture.git("repo", &["commit", "-q", "-m", "seed"]);
    fixture.git("repo", &["checkout", "-q", "-b", "side"]);
    fixture.write("repo/conflict", "side");
    fixture.git("repo", &["commit", "-q", "-am", "side"]);
    fixture.git("repo", &["checkout", "-q", "main"]);
    fixture.write("repo/conflict", "main");
    fixture.git("repo", &["commit", "-q", "-am", "main"]);
    let merged = fixture.run("repo", &["merge", "-q", "side"]);
    assert!(!merged.status.unwrap().success());

    fixture.write("repo/modified", "changed");
    fixture.write("repo/staged", "changed");
    fixture.git("repo", &["add", "staged"]);
    fixture.write("repo/both", "changed");
    fixture.git("repo", &["add", "both"]);
    fixture.write("repo/both", "changed again");
    std::fs::remove_file(fixture.path("repo/deleted")).unwrap();
    fixture.git("repo", &["rm", "-q", "removed"]);
    fixture.git("repo", &["mv", "moved", "moved too"]);
    fixture.write("repo/added é", "new");
    fixture.git("repo", &["add", "added é"]);
    fixture.write("repo/folder/untracked", "new");
    // Only Linux and macOS allow a line break in a name.
    let line_break = cfg!(unix).then(|| {
        fixture.write("repo/line\nbreak", "new");
        "line\nbreak"
    });

    let snapshot = read(100).unwrap();
    assert_eq!(snapshot.head.branch.as_deref(), Some("main"));
    assert!(!snapshot.head.detached && !snapshot.head.unborn);
    assert_eq!(snapshot.head.commit.as_ref().map(String::len), Some(40));
    assert_eq!(snapshot.operation, RepositoryOperation::Merge);
    let letters = |path: &str| {
        snapshot
            .entries
            .iter()
            .find(|entry| entry.path == path.as_bytes())
            .map(|entry| (entry.kind, [entry.x, entry.y]))
    };
    assert_eq!(letters("modified"), Some((EntryKind::Changed, *b".M")));
    assert_eq!(letters("staged"), Some((EntryKind::Changed, *b"M.")));
    assert_eq!(letters("both"), Some((EntryKind::Changed, *b"MM")));
    assert_eq!(letters("deleted"), Some((EntryKind::Changed, *b".D")));
    assert_eq!(letters("removed"), Some((EntryKind::Changed, *b"D.")));
    assert_eq!(letters("moved too"), Some((EntryKind::Renamed, *b"R.")));
    assert_eq!(letters("added é"), Some((EntryKind::Changed, *b"A.")));
    assert_eq!(letters("conflict"), Some((EntryKind::Unmerged, *b"UU")));
    assert_eq!(
        letters("folder/untracked"),
        Some((EntryKind::Untracked, *b"??"))
    );
    let renamed = snapshot
        .entries
        .iter()
        .find(|entry| entry.kind == EntryKind::Renamed)
        .unwrap();
    assert_eq!(renamed.original.as_deref(), Some(&b"moved"[..]));
    if let Some(line_break) = line_break {
        assert_eq!(letters(line_break), Some((EntryKind::Untracked, *b"??")));
    }
    assert_eq!(
        snapshot.counts,
        Counts {
            merge: 1,
            index: 5,
            working_tree: 3,
            untracked: 1 + usize::from(line_break.is_some()),
        }
    );
    assert!(!snapshot.truncated);

    let truncated = read(3).unwrap();
    assert!(truncated.truncated);
    assert_eq!(truncated.entries, snapshot.entries[..3]);
}

#[test]
fn status_reads_the_submodules_inside_the_working_tree_and_the_first_ones_checked_out() {
    let fixture = Fixture::new();
    fixture.repository("root");
    let declared = |name: &str| format!("[submodule \"{name}\"]\n\tpath = {name}\n\turl = ../x\n");
    let names = (0..12)
        .map(|index| format!("libs/{index}"))
        .collect::<Vec<_>>();
    let mut text =
        "[core]\n\tpath = other\n\turl = ../x\n[submodule \"a\"]\n\tpath = a\n".to_owned();
    text.push_str(&declared("../outside"));
    for name in &names {
        text.push_str(&declared(name));
    }
    fixture.write("root/.gitmodules", &text);
    for name in ["libs/1", "libs/11"] {
        fixture.repository(&format!("root/{name}"));
    }

    let found = fixture.found("root");
    let snapshot = status(&found, 100, &fixture.limits(), &fixture.output).unwrap();
    let path = |name: &str| fixture.path(&format!("root/{name}"));
    assert_eq!(
        snapshot.submodules.declared.to_vec(),
        names.iter().map(|name| path(name)).collect::<Vec<_>>()
    );
    assert_eq!(snapshot.submodules.opening, [path("libs/1")]);
}

#[test]
fn status_reads_where_the_upstream_is_while_the_branch_lacks_its_commits() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    fixture.git("repo", &["commit", "-q", "--allow-empty", "-m", "one"]);
    fixture.git("repo", &["branch", "other"]);
    fixture.git("repo", &["branch", "-q", "--set-upstream-to=other"]);
    let found = fixture.found("repo");
    let upstream = || {
        status(&found, 100, &fixture.limits(), &fixture.output)
            .unwrap()
            .upstream
            .unwrap()
    };
    assert_eq!(
        (upstream().divergence, upstream().commit),
        (Some((0, 0)), None)
    );

    fixture.git("repo", &["checkout", "-q", "other"]);
    fixture.git("repo", &["commit", "-q", "--allow-empty", "-m", "two"]);
    fixture.git("repo", &["checkout", "-q", "main"]);
    let ahead = upstream();
    assert_eq!(ahead.divergence, Some((0, 1)));
    assert_eq!(ahead.commit, Some(fixture.commit_of("repo", "other")));
}

#[test]
fn a_working_tree_without_its_git_directory_is_no_repository() {
    let fixture = Fixture::new();
    fixture.repository("root");
    fixture.repository("root/nested");
    let nested = fixture.found("root/nested");
    std::fs::remove_dir_all(fixture.path("root/nested/.git")).unwrap();
    let refused = status(&nested, 100, &fixture.limits(), &fixture.output).unwrap_err();
    assert_eq!(
        refused.git_error_code,
        Some(GitErrorCode::NotAGitRepository)
    );
}
