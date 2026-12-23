//! The reads beside a graph that look at more than its commits: the preview of a merge leaves the
//! repository and the machine as they were, every working tree is told with its uncommitted
//! changes, and a reference's log says where it was and when.

use super::{
    super::{
        preview::{MERGE_BASE_VERSION, PreviewQuery, preview},
        reflog::{Entry, entries},
        status::Counts,
        worktrees::worktrees,
    },
    fixture::Fixture,
    history::version,
};
use std::{fs, path::Path};

/// Every file below `folder`, with its size.
fn files(folder: &Path) -> Vec<(String, u64)> {
    let mut found = Vec::new();
    for entry in fs::read_dir(folder).unwrap() {
        let entry = entry.unwrap();
        if entry.file_type().unwrap().is_dir() {
            found.extend(files(&entry.path()));
        } else {
            let path = entry.path().to_str().unwrap().to_owned();
            found.push((path, entry.metadata().unwrap().len()));
        }
    }
    found.sort_unstable();
    found
}

#[test]
fn a_preview_names_what_would_conflict_and_leaves_nothing_behind() {
    let fixture = Fixture::new();
    // What the merge makes is found nowhere else on the machine.
    let own = fixture.repository("repo");
    let commit = |branch: &str, file: &str, content: &str| {
        fixture.write(&format!("repo/{file}"), &format!("{content}\n{own}\n"));
        fixture.git("repo", &["add", file]);
        fixture.git("repo", &["commit", "-q", "-m", branch]);
    };
    commit("base", "a.txt", "base");
    for (branch, file) in [("topic", "a.txt"), ("apart", "b.txt")] {
        fixture.git("repo", &["checkout", "-q", "-b", branch, "main"]);
        commit(branch, file, branch);
    }
    fixture.git("repo", &["checkout", "-q", "apart"]);
    commit("apart", "a.txt", "main");
    fixture.git("repo", &["checkout", "-q", "main"]);
    commit("main", "a.txt", "main");
    // The tree of a merge with conflicts, which no commit has.
    fixture.git("", &["clone", "-q", "repo", "elsewhere"]);
    fixture.git("elsewhere", &["branch", "-q", "topic", "origin/topic"]);
    let tried = ["merge-tree", "--write-tree", "main", "topic"];
    let tried = String::from_utf8(fixture.run("elsewhere", &tried).stdout).unwrap();
    let (folder, file) = tried.lines().next().unwrap().split_at(2);

    let before = files(Path::new(&own));
    let conflicts = |theirs: &str, base: Option<&str>| {
        let query = PreviewQuery {
            ours: "main".to_owned(),
            theirs: theirs.to_owned(),
            base: base.map(str::to_owned),
        };
        let (found, limits) = (fixture.found("repo"), fixture.limits());
        preview(&found, version(&fixture), &query, &limits, &fixture.output)
    };
    let file_in_both = fixture.path("repo/a.txt");
    assert_eq!(
        conflicts("topic", None).unwrap(),
        Some(vec![file_in_both.clone()])
    );
    assert_eq!(conflicts("apart~1", None).unwrap(), Some(vec![]));
    // As a pick of the last commit of `topic` alone, and as one of what is here already. A Git that
    // takes no base for it cannot tell.
    let tells = version(&fixture) >= MERGE_BASE_VERSION;
    assert_eq!(
        conflicts("topic", Some("topic~1")).unwrap(),
        tells.then(|| vec![file_in_both])
    );
    assert_eq!(
        conflicts("apart", Some("apart~1")).unwrap(),
        tells.then(Vec::new)
    );
    assert!(conflicts("missing", None).is_err());
    assert_eq!(files(Path::new(&own)), before);
    let left = fs::read_dir(std::env::temp_dir()).unwrap().flatten();
    let left = left.map(|entry| entry.path().join(folder).join(file));
    assert_eq!(left.filter(|object| object.exists()).count(), 0);
}

#[test]
fn every_working_tree_is_told_with_its_uncommitted_changes() {
    let fixture = Fixture::new();
    let main = fixture.repository("repo");
    fixture.write("repo/a.txt", "a\n");
    fixture.git("repo", &["add", "."]);
    fixture.git("repo", &["commit", "-q", "-m", "first"]);
    let first = fixture.commit_of("repo", "HEAD");
    let add = ["worktree", "add", "-q"];
    for arguments in [
        ["-b", "topic", "../on a branch"].as_slice(),
        &["--detach", "../detached"],
        &["-b", "lost", "../gone"],
    ] {
        fixture.git("repo", &[&add, arguments].concat());
    }
    fixture.git("repo", &["worktree", "lock", "../detached"]);
    fs::remove_dir_all(fixture.path("gone")).unwrap();
    fixture.write("repo/a.txt", "changed\n");
    fixture.write("on a branch/b.txt", "staged\n");
    fixture.git("on a branch", &["add", "."]);
    fixture.write("on a branch/c.txt", "untracked\n");

    let (found, limits) = (fixture.found("repo"), fixture.limits());
    let listed = worktrees(&found, version(&fixture), true, &limits, &fixture.output).unwrap();
    assert_eq!(listed[0].path, main, "the main one comes first");
    let changed = |index, working_tree, untracked| {
        Some(Counts {
            merge: 0,
            index,
            working_tree,
            untracked,
        })
    };
    let mut told = listed
        .iter()
        .map(|tree| {
            assert_eq!(tree.commit.as_deref(), Some(first.as_str()));
            let kept = (tree.bare, tree.locked, tree.prunable);
            (
                tree.path.clone(),
                tree.branch.as_deref(),
                kept,
                tree.changes,
            )
        })
        .collect::<Vec<_>>();
    told.sort_by(|one, other| one.0.cmp(&other.0));
    let mut expected = [
        (
            main,
            Some("refs/heads/main"),
            (false, false, false),
            changed(0, 1, 0),
        ),
        (
            fixture.path("on a branch"),
            Some("refs/heads/topic"),
            (false, false, false),
            changed(1, 0, 1),
        ),
        (
            fixture.path("detached"),
            None,
            (false, true, false),
            changed(0, 0, 0),
        ),
        (
            fixture.path("gone"),
            Some("refs/heads/lost"),
            (false, false, true),
            None,
        ),
    ];
    expected.sort_by(|one, other| one.0.cmp(&other.0));
    assert_eq!(told, expected);
}

#[test]
fn a_references_log_says_where_it_was_and_when() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let limits = fixture.limits();
    let log = |reference: &str, limit| {
        let found = fixture.found("repo");
        entries(&found, reference, limit, &limits, &fixture.output).unwrap()
    };
    assert_eq!(log("refs/heads/main", 10), [], "it has no commit yet");
    let commits = [(1, "first"), (2, "second"), (3, "third")].map(|(minutes, message)| {
        let arguments = ["commit", "-q", "--allow-empty", "-m", message];
        fixture.git_at("repo", &arguments, minutes);
        fixture.commit_of("repo", "HEAD")
    });
    fixture.git_at("repo", &["reset", "-q", "--hard", "HEAD~2"], 4);
    let entry = |commit: &String, minutes: i64, message: &str| Entry {
        commit: commit.clone(),
        time: 1_700_000_000 + minutes * 60,
        message: message.to_owned(),
    };
    assert_eq!(
        log("refs/heads/main", 2),
        [
            entry(&commits[0], 4, "reset: moving to HEAD~2"),
            entry(&commits[2], 3, "commit: third"),
        ]
    );
    assert_eq!(log("HEAD", 10).len(), 4);
    assert_eq!(log("refs/heads/missing", 10), []);
}
