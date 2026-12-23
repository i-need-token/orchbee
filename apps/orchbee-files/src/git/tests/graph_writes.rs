//! The writes of the graph on temporary repositories, and on a local bare remote. A write whose
//! precondition is gone changes nothing, commits are applied past those that change nothing here, a
//! conflict leaves what `git.sequence` goes on with while any other refusal leaves nothing in
//! progress, a merge commits what it was asked to and no uncommitted change, and a push names what
//! it replaces.

mod rewriting;

use super::{
    super::{
        errors::{GitError, GitErrorCode},
        graph_writes::{Applied, Apply, GraphWrite, MergeWith, PushedRef, Rewrite, execute},
        mutations::Context,
        status::operation,
    },
    fixture::Fixture,
};
use orchbee_files_protocol::{
    CommitName, ErrorCode, FastForward, PushForce, RepositoryOperation, ResetMode, RewriteAction,
    RewriteStep, SequenceAction, SequenceOperation,
};

fn run(fixture: &Fixture, relative: &str, write: &GraphWrite) -> Result<(), GitError> {
    let limits = fixture.limits();
    let context = Context {
        limits: &limits,
        output: &fixture.output,
        relay: None,
    };
    execute(&fixture.found(relative), write, &context)
}

/// Why `write` failed: the code of a Git failure, or else the general one.
fn refusal(fixture: &Fixture, write: &GraphWrite) -> Result<GitErrorCode, ErrorCode> {
    let error = run(fixture, "repo", write).unwrap_err();
    error.git_error_code.ok_or(error.code)
}

/// Commits `file` with `content` and returns the commit.
fn commit(fixture: &Fixture, file: &str, content: &str, message: &str) -> String {
    fixture.write(&format!("repo/{file}"), content);
    fixture.git("repo", &["add", "--", file]);
    fixture.git("repo", &["commit", "-q", "-m", message]);
    fixture.commit_of("repo", "HEAD")
}

/// All a write may change: the operation in progress, every reference, HEAD, the stashes, what is
/// staged and the working tree's files.
type Everything = (RepositoryOperation, [String; 3]);

fn everything(fixture: &Fixture) -> Everything {
    let status = [
        "status",
        "--porcelain=v2",
        "--branch",
        "--show-stash",
        "--untracked-files=all",
    ];
    let told = [["for-each-ref"].as_slice(), &status, &["diff"]];
    (
        operation(&fixture.found("repo").git_dir),
        told.map(|arguments| fixture.git("repo", arguments)),
    )
}

/// Whether nothing is in progress or uncommitted.
fn is_clean((operation, [_, status, _]): &Everything) -> bool {
    *operation == RepositoryOperation::None && status.lines().all(|line| line.starts_with('#'))
}

/// The subjects of the commits after `base` up to HEAD, oldest first.
fn subjects(fixture: &Fixture, base: &str) -> Vec<String> {
    let range = format!("{base}..HEAD");
    let listed = fixture.git("repo", &["log", "--reverse", "--format=%s", &range]);
    listed.lines().map(str::to_owned).collect()
}

#[test]
fn a_write_whose_precondition_is_gone_or_that_git_refuses_changes_nothing() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let first = commit(&fixture, "a.txt", "1\n", "first");
    let second = commit(&fixture, "a.txt", "2\n", "second");
    fixture.git("repo", &["branch", "topic", &first]);
    fixture.write("repo/a.txt", "stashed\n");
    fixture.git("repo", &["stash", "push", "-q"]);
    let stash = fixture.commit_of("repo", "stash@{0}");
    fixture.write("repo/a.txt", "uncommitted\n");
    let before = everything(&fixture);

    let [name, main] = ["topic", "main"].map(str::to_owned);
    let moved = |name: &str, commit: &str, from: &str| GraphWrite::BranchMove {
        name: name.to_owned(),
        commit: commit.to_owned(),
        from: from.to_owned(),
    };
    let reset = |mode, commit: &str, head: &str| GraphWrite::Reset {
        commit: commit.to_owned(),
        mode,
        head: head.to_owned(),
    };
    let branch = |commit: &str, name: &str| GraphWrite::StashBranch {
        index: 0,
        commit: commit.to_owned(),
        name: name.to_owned(),
    };
    let step = RewriteStep {
        commit: CommitName::new(second.as_str()).unwrap(),
        action: RewriteAction::Drop,
    };
    let rewrite = GraphWrite::Rewrite(Rewrite {
        head: first.clone(),
        base: Some(first.clone()),
        steps: vec![step],
        autostash: true,
    });
    for (write, code) in [
        (
            reset(ResetMode::Hard, &first, &first),
            Err(ErrorCode::StaleRevision),
        ),
        (
            moved(&name, &second, &second),
            Err(ErrorCode::StaleRevision),
        ),
        (branch(&second, "kept"), Err(ErrorCode::StaleRevision)),
        (rewrite, Err(ErrorCode::StaleRevision)),
        (
            moved("--list", &second, &first),
            Err(ErrorCode::InvalidRequest),
        ),
        (
            reset(ResetMode::Keep, &first, &second),
            Ok(GitErrorCode::LocalChangesOverwritten),
        ),
        (
            moved(&main, &first, &second),
            Ok(GitErrorCode::WorktreeBranchAlreadyUsed),
        ),
        (branch(&stash, &name), Ok(GitErrorCode::BranchAlreadyExists)),
    ] {
        assert_eq!(refusal(&fixture, &write), code, "{write:?}");
        assert_eq!(everything(&fixture), before, "{write:?}");
    }

    run(&fixture, "repo", &moved(&name, &second, &first)).unwrap();
    assert_eq!(fixture.commit_of("repo", "topic"), second);
    fixture.git("repo", &["stash", "drop", "-q"]);
    let store = GraphWrite::StashStore {
        commit: stash.clone(),
        message: "brought back".to_owned(),
    };
    run(&fixture, "repo", &store).unwrap();
    assert_eq!(
        fixture.git("repo", &["stash", "list", "--format=%H %gs"]),
        format!("{stash} brought back\n")
    );
    run(&fixture, "repo", &reset(ResetMode::Hard, &first, &second)).unwrap();
    assert_eq!(fixture.git("repo", &["diff", &first]), "");
    run(&fixture, "repo", &branch(&stash, "kept")).unwrap();
    assert_eq!(
        fixture.git("repo", &["diff", "--name-only", &second]),
        "a.txt\n"
    );
}

#[test]
fn commits_are_applied_past_those_that_change_nothing_and_stop_at_a_conflict() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let base = commit(&fixture, "a.txt", "base\n", "base");
    fixture.git("repo", &["checkout", "-q", "-b", "topic"]);
    let here = commit(&fixture, "here.txt", "same\n", "already here");
    let conflicting = commit(&fixture, "a.txt", "topic\n", "conflicting");
    let new = commit(&fixture, "new.txt", "new\n", "new");
    let other = commit(&fixture, "other.txt", "other\n", "other");
    fixture.git("repo", &["checkout", "-q", "-b", "side", &base]);
    commit(&fixture, "side.txt", "side\n", "side");
    fixture.git("repo", &["merge", "-q", "--no-edit", "topic"]);
    let merge = fixture.commit_of("repo", "HEAD");
    fixture.git("repo", &["checkout", "-q", "main"]);
    let main = commit(&fixture, "a.txt", "main\n", "on main");
    commit(&fixture, "here.txt", "same\n", "the same");
    let apply = |what, commits: &[&String]| Apply {
        what,
        commits: commits.iter().copied().cloned().collect(),
        mainline: None,
        commit: true,
    };
    let pick =
        |commits: &[&String]| GraphWrite::Apply(apply(Applied::Pick { origin: false }, commits));

    // Nothing is applied when all of it is here, when a merge says not against which parent, or
    // when a file is in the way.
    fixture.write("repo/new.txt", "untracked\n");
    let before = everything(&fixture);
    for (commits, code) in [
        (vec![&here], Ok(GitErrorCode::NothingToCommit)),
        (vec![&other, &merge], Ok(GitErrorCode::MainlineRequired)),
        (vec![&new, &other], Err(ErrorCode::GitFailed)),
    ] {
        assert_eq!(refusal(&fixture, &pick(&commits)), code);
        assert_eq!(everything(&fixture), before);
    }
    std::fs::remove_file(fixture.path("repo/new.txt")).unwrap();

    let start = fixture.commit_of("repo", "HEAD");
    let origin = Applied::Pick { origin: true };
    let passed = GraphWrite::Apply(apply(origin, &[&here, &new]));
    run(&fixture, "repo", &passed).unwrap();
    assert_eq!(subjects(&fixture, &start), ["new"]);
    let message = fixture.git("repo", &["log", "-1", "--format=%B"]);
    assert!(message.contains(&format!("cherry picked from commit {new}")));

    // It stops at the conflict with what came before applied, and goes on once that is resolved.
    let start = fixture.commit_of("repo", "HEAD");
    let stopped = pick(&[&other, &conflicting, &here]);
    assert_eq!(
        refusal(&fixture, &stopped),
        Ok(GitErrorCode::CherryPickConflict)
    );
    let sequence = |operation, action| GraphWrite::Sequence { operation, action };
    let resume = sequence(SequenceOperation::CherryPick, SequenceAction::Continue);
    assert_eq!(
        refusal(&fixture, &resume),
        Ok(GitErrorCode::UnmergedChanges)
    );
    assert_eq!(
        refusal(&fixture, &pick(&[&new])),
        Ok(GitErrorCode::OperationInProgress)
    );
    fixture.write("repo/a.txt", "both\n");
    fixture.git("repo", &["add", "a.txt"]);
    run(&fixture, "repo", &resume).unwrap();
    assert_eq!(subjects(&fixture, &start), ["other", "conflicting"]);
    let clean = everything(&fixture);
    assert!(is_clean(&clean), "{clean:?}");

    let conflict = GraphWrite::Apply(apply(Applied::Revert, &[&main, &new]));
    let conflicted = Ok(GitErrorCode::RevertConflict);
    assert_eq!(refusal(&fixture, &conflict), conflicted);
    let revert = |action| sequence(SequenceOperation::Revert, action);
    run(&fixture, "repo", &revert(SequenceAction::Abort)).unwrap();
    assert_eq!(everything(&fixture), clean);

    // Whoever commits what it stopped at by themselves still has the rest before them.
    assert_eq!(refusal(&fixture, &conflict), conflicted);
    commit(&fixture, "a.txt", "resolved\n", "resolved by hand");
    assert_eq!(
        operation(&fixture.found("repo").git_dir),
        RepositoryOperation::Revert
    );
    run(&fixture, "repo", &revert(SequenceAction::Continue)).unwrap();
    assert_eq!(
        fixture.git("repo", &["show", "--name-status", "--format="]),
        "D\tnew.txt\n"
    );
    fixture.git("repo", &["reset", "-q", "--hard", "HEAD~2"]);
    assert_eq!(everything(&fixture), clean);

    let staged = GraphWrite::Apply(Apply {
        commit: false,
        ..apply(Applied::Revert, &[&new])
    });
    let head = fixture.commit_of("repo", "HEAD");
    run(&fixture, "repo", &staged).unwrap();
    assert_eq!(fixture.commit_of("repo", "HEAD"), head);
    assert_eq!(
        fixture.git("repo", &["diff", "--cached", "--name-status"]),
        "D\tnew.txt\n"
    );
}

#[test]
fn a_squash_commits_the_merged_changes_and_no_uncommitted_one() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    commit(&fixture, "a.txt", "1\n2\n3\n4\n5\n", "base");
    commit(&fixture, "b.txt", "base\n", "another file");
    fixture.git("repo", &["branch", "behind"]);
    fixture.git("repo", &["checkout", "-q", "-b", "topic"]);
    commit(&fixture, "a.txt", "1\n2\n3\n4\nfive\n", "changes a line");
    commit(&fixture, "c.txt", "new\n", "adds a file");
    fixture.git("repo", &["checkout", "-q", "main"]);
    commit(&fixture, "d.txt", "main\n", "goes on");

    let merge = |fast_forward, message: Option<&str>| MergeWith {
        revision: "topic".to_owned(),
        fast_forward,
        squash: true,
        commit: true,
        message: message.map(str::to_owned),
        autostash: true,
    };
    // One branch only has to move forward, the other goes on by itself; a message may hold a line
    // that an editor would take for a comment.
    for branch in ["behind", "main"] {
        fixture.git("repo", &["checkout", "-q", branch]);
        fixture.write("repo/b.txt", "staged\n");
        fixture.git("repo", &["add", "b.txt"]);
        fixture.write("repo/a.txt", "one\n2\n3\n4\n5\n");
        let before = fixture.commit_of("repo", "HEAD");
        let squash = merge(FastForward::Allow, Some("#1 Take it\n\nWith a body\n"));

        let unready = MergeWith {
            autostash: false,
            ..squash.clone()
        };
        let all = everything(&fixture);
        assert_eq!(
            refusal(&fixture, &GraphWrite::MergeWith(unready)),
            Ok(GitErrorCode::DirtyWorkTree)
        );
        assert_eq!(everything(&fixture), all);

        run(&fixture, "repo", &GraphWrite::MergeWith(squash.clone())).unwrap();
        assert_eq!(
            fixture
                .git("repo", &["log", "-1", "--format=%P%n%B"])
                .trim(),
            format!("{before}\n#1 Take it\n\nWith a body")
        );
        assert_eq!(
            fixture.git("repo", &["diff", "--name-only", "HEAD~1", "HEAD"]),
            "a.txt\nc.txt\n"
        );
        let left = fixture.git("repo", &["diff", "HEAD", "--unified=0"]);
        let left = left.lines().filter(|line| line.starts_with(['+', '-']));
        let left = left.filter(|line| !line.starts_with("+++") && !line.starts_with("---"));
        assert_eq!(
            left.collect::<Vec<_>>(),
            ["-1", "+one", "-base", "+staged"],
            "{branch}"
        );
        assert_eq!(fixture.git("repo", &["stash", "list"]), "");

        // There is nothing left to take, so everything stays as it is.
        let all = everything(&fixture);
        assert_eq!(
            refusal(&fixture, &GraphWrite::MergeWith(squash)),
            Ok(GitErrorCode::NothingToCommit)
        );
        assert_eq!(everything(&fixture), all, "{branch}");
        fixture.git("repo", &["reset", "-q", "--hard"]);
    }
}

#[test]
fn a_merge_moves_commits_or_stops_as_it_was_asked_to() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    commit(&fixture, "a.txt", "base\n", "base");
    fixture.git("repo", &["checkout", "-q", "-b", "topic"]);
    let topic = commit(&fixture, "a.txt", "topic\n", "on topic");
    fixture.git("repo", &["checkout", "-q", "main"]);
    let merge = |fast_forward, commit, message: Option<&str>| {
        GraphWrite::MergeWith(MergeWith {
            revision: "topic".to_owned(),
            fast_forward,
            squash: false,
            commit,
            message: message.map(str::to_owned),
            autostash: false,
        })
    };

    let start = fixture.commit_of("repo", "HEAD");
    run(
        &fixture,
        "repo",
        &merge(FastForward::Never, true, Some("Take topic")),
    )
    .unwrap();
    assert_eq!(
        fixture.git("repo", &["log", "-1", "--format=%P %s"]),
        format!("{start} {topic} Take topic\n")
    );
    fixture.git("repo", &["reset", "-q", "--hard", &start]);
    run(&fixture, "repo", &merge(FastForward::Never, false, None)).unwrap();
    assert_eq!(fixture.commit_of("repo", "HEAD"), start);
    assert_eq!(fixture.commit_of("repo", "MERGE_HEAD"), topic);
    let sequence = |action| GraphWrite::Sequence {
        operation: SequenceOperation::Merge,
        action,
    };
    run(&fixture, "repo", &sequence(SequenceAction::Continue)).unwrap();
    assert_eq!(
        fixture.git("repo", &["log", "-1", "--format=%P"]),
        format!("{start} {topic}\n")
    );

    fixture.git("repo", &["reset", "-q", "--hard", &start]);
    commit(&fixture, "a.txt", "main\n", "on main");
    let before = everything(&fixture);
    assert_eq!(
        refusal(&fixture, &merge(FastForward::Only, true, None)),
        Ok(GitErrorCode::BranchFastForwardRejected)
    );
    assert_eq!(everything(&fixture), before);
    assert_eq!(
        refusal(&fixture, &merge(FastForward::Allow, true, None)),
        Ok(GitErrorCode::Conflict)
    );
    run(&fixture, "repo", &sequence(SequenceAction::Abort)).unwrap();
    assert_eq!(everything(&fixture), before);
}

#[test]
fn a_push_names_what_it_replaces_and_a_fetch_only_moves_a_branch_forward() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let first = commit(&fixture, "a.txt", "1\n", "first");
    let second = commit(&fixture, "a.txt", "2\n", "second");
    fixture.git("", &["init", "-q", "--bare", "-b", "main", "remote.git"]);
    let url = fixture.path("remote.git");
    fixture.git("repo", &["remote", "add", "origin", &url]);
    let push = |entries: &[(Option<&str>, &str, Option<&str>)], force, set_upstream| {
        let references = entries.iter().map(|(source, target, expected)| PushedRef {
            source: source.map(str::to_owned),
            target: (*target).to_owned(),
            expected: expected.map(str::to_owned),
        });
        GraphWrite::PushRefs {
            remote: "origin".to_owned(),
            references: references.collect(),
            force,
            set_upstream,
        }
    };
    let there = |name: &str| {
        let listed = fixture.git(
            "remote.git",
            &["for-each-ref", "--format=%(objectname)", name],
        );
        listed.trim_end().to_owned()
    };
    let main = Some("refs/heads/main");

    // A branch and a single commit at once, each under the name it is to have there.
    let both = [
        (main, "refs/heads/main", None),
        (Some(first.as_str()), "refs/heads/part", None),
    ];
    run(&fixture, "repo", &push(&both, PushForce::None, false)).unwrap();
    assert_eq!(
        [there("refs/heads/main"), there("refs/heads/part")],
        [second.clone(), first.clone()]
    );

    // A lease holds only while the remote's branch is where the request says, whatever a fetch
    // brought here meanwhile; without a commit, there must be no such branch.
    fixture.git("repo", &["commit", "-q", "--amend", "-m", "amended"]);
    let amended = fixture.commit_of("repo", "HEAD");
    for expected in [Some(first.as_str()), None] {
        let entry = [(main, "refs/heads/main", expected)];
        assert_eq!(
            refusal(&fixture, &push(&entry, PushForce::Lease, false)),
            Ok(GitErrorCode::ForcePushWithLeaseRejected)
        );
        assert_eq!(there("refs/heads/main"), second);
    }
    let entry = [
        (main, "refs/heads/main", Some(second.as_str())),
        (main, "refs/heads/new", None),
        (None, "refs/heads/part", Some(first.as_str())),
    ];
    run(&fixture, "repo", &push(&entry, PushForce::Lease, false)).unwrap();
    assert_eq!(
        ["main", "new", "part"].map(|name| there(&format!("refs/heads/{name}"))),
        [amended.clone(), amended.clone(), String::new()]
    );

    let upstream = || {
        let format = ["for-each-ref", "--format=%(upstream)", "refs/heads/main"];
        fixture.git("repo", &format).trim_end().to_owned()
    };
    let entry = [(main, "refs/heads/new", None)];
    run(&fixture, "repo", &push(&entry, PushForce::None, true)).unwrap();
    assert_eq!(upstream(), "refs/remotes/origin/new");
    for tracked in [Some("refs/remotes/origin/main"), None, None] {
        let track = GraphWrite::BranchTrack {
            name: "main".to_owned(),
            upstream: tracked.map(str::to_owned),
        };
        run(&fixture, "repo", &track).unwrap();
        assert_eq!(upstream(), tracked.unwrap_or_default());
    }

    // The remote's branch goes on; `behind` can follow it, `apart` cannot, and the branch that is
    // checked out would leave its files behind.
    fixture.git("", &["clone", "-q", "remote.git", "elsewhere"]);
    fixture.configure("elsewhere");
    fixture.git(
        "elsewhere",
        &["commit", "-q", "--allow-empty", "-m", "third"],
    );
    fixture.git("elsewhere", &["push", "-q", "origin", "main"]);
    let third = fixture.commit_of("elsewhere", "HEAD");
    fixture.git("repo", &["branch", "-q", "behind", "main"]);
    fixture.git("repo", &["branch", "-q", "apart", &second]);
    let fetch = |branch: &str, into: &str| GraphWrite::BranchFetch {
        remote: "origin".to_owned(),
        branch: branch.to_owned(),
        into: into.to_owned(),
    };
    run(&fixture, "repo", &fetch("main", "behind")).unwrap();
    assert_eq!(fixture.commit_of("repo", "behind"), third);
    let before = everything(&fixture);
    for (write, code) in [
        (
            fetch("main", "apart"),
            Ok(GitErrorCode::BranchFastForwardRejected),
        ),
        (
            fetch("main", "main"),
            Ok(GitErrorCode::WorktreeBranchAlreadyUsed),
        ),
        (fetch("*", "all"), Err(ErrorCode::InvalidRequest)),
    ] {
        assert_eq!(refusal(&fixture, &write), code, "{write:?}");
        assert_eq!(everything(&fixture), before, "{write:?}");
    }
}
