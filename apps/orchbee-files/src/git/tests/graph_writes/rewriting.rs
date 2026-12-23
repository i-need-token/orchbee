//! `git.rewrite` on temporary repositories: the listed commits become what the steps say, with
//! their authors and dates, and the rest follows; a conflict stops it as it stops any rebase; and
//! a request that does not fit the history changes nothing.

use super::{
    super::super::{
        errors::GitErrorCode,
        graph_writes::{GraphWrite, Rewrite},
    },
    Fixture, commit, everything, is_clean, refusal, run, subjects,
};
use orchbee_files_protocol::{
    CommitName, ErrorCode, GitMessage, RewriteAction, RewriteStep, SequenceAction,
    SequenceOperation,
};

fn message(text: &str) -> GitMessage {
    GitMessage::new(text).unwrap()
}

fn rewrite(
    head: &str,
    base: Option<&str>,
    steps: &[(&str, RewriteAction)],
    autostash: bool,
) -> GraphWrite {
    let steps = steps.iter().map(|(commit, action)| RewriteStep {
        commit: CommitName::new(*commit).unwrap(),
        action: action.clone(),
    });
    GraphWrite::Rewrite(Rewrite {
        head: head.to_owned(),
        base: base.map(str::to_owned),
        steps: steps.collect(),
        autostash,
    })
}

#[test]
fn commits_become_what_the_steps_say_and_keep_their_authors() {
    // The rebase runs an editor through a shell, which would take such a path apart.
    let relative = if cfg!(windows) {
        "it's $HOME & more"
    } else {
        "it's \"$HOME\" & more"
    };
    let fixture = Fixture::new();
    fixture.repository(relative);
    let commits = [
        "base", "one", "two", "three", "four", "five", "six", "seven",
    ];
    let commits = (0..).zip(commits).map(|(minutes, name)| {
        fixture.write(&format!("{relative}/{name}.txt"), name);
        fixture.git(relative, &["add", "."]);
        let author = format!("--author={name} <{name}@example.invalid>");
        let body = format!("{name}\n\n#{minutes} of them");
        let arguments = ["commit", "-q", "--cleanup=verbatim", "-m", &body, &author];
        fixture.git_at(relative, &arguments, minutes);
        fixture.commit_of(relative, "HEAD")
    });
    let commits = commits.collect::<Vec<_>>();
    let [base, one, two, three, four, five, six, seven] = commits.as_slice() else {
        panic!("eight commits");
    };
    fixture.write(&format!("{relative}/base.txt"), "uncommitted");

    let steps = [
        (one.as_str(), RewriteAction::Pick),
        (three, RewriteAction::Reword(message("third\n\n#3 'now'"))),
        (two, RewriteAction::Pick),
        (four, RewriteAction::Fixup),
        (five, RewriteAction::Squash(None)),
        (six, RewriteAction::Drop),
    ];
    let write = rewrite(seven, Some(base), &steps, true);
    run(&fixture, relative, &write).unwrap();

    let format = "--format=%an %at%n%B%x00";
    let listed = fixture.git(relative, &["log", "--reverse", format, &format!("{one}..")]);
    let listed = listed.split('\0').map(str::trim).collect::<Vec<_>>();
    assert_eq!(
        listed,
        [
            "three 1700000180\nthird\n\n#3 'now'",
            "two 1700000120\ntwo\n\n#2 of them\n\nfive\n\n#5 of them",
            "seven 1700000420\nseven\n\n#7 of them",
            "",
        ]
    );
    let files = |range: &str| fixture.git(relative, &["diff", "--name-status", range]);
    assert_eq!(files(&format!("{seven}..HEAD")), "D\tsix.txt\n");
    assert_eq!(
        files("HEAD~2..HEAD~1"),
        "A\tfive.txt\nA\tfour.txt\nA\ttwo.txt\n"
    );
    assert_eq!(files("HEAD"), "M\tbase.txt\n");
    let status = fixture.git(relative, &["status"]);
    assert!(
        status.starts_with("On branch main\nChanges not staged"),
        "{status}"
    );

    // Down to the first commit, which has nothing before it.
    let head = fixture.commit_of(relative, "HEAD");
    let steps = [
        (base.as_str(), RewriteAction::Drop),
        (one, RewriteAction::Reword(message("begins here"))),
    ];
    run(&fixture, relative, &rewrite(&head, None, &steps, true)).unwrap();
    let listed = fixture.git(relative, &["log", "--reverse", "--format=%s %an"]);
    assert_eq!(
        listed,
        "begins here one\nthird three\ntwo two\nseven seven\n"
    );
}

#[test]
fn a_rewrite_stopped_by_a_conflict_goes_on_as_any_rebase_does() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let base = commit(&fixture, "a.txt", "0\n", "base");
    let one = commit(&fixture, "a.txt", "1\n", "one");
    let two = commit(&fixture, "a.txt", "2\n", "two");
    let three = commit(&fixture, "b.txt", "3\n", "three");
    let steps = [
        (two.as_str(), RewriteAction::Reword(message("second"))),
        (&one, RewriteAction::Pick),
    ];
    let write = rewrite(&three, Some(&base), &steps, false);
    let before = everything(&fixture);
    let sequence = |action| GraphWrite::Sequence {
        operation: SequenceOperation::Rebase,
        action,
    };
    assert_eq!(refusal(&fixture, &write), Ok(GitErrorCode::Conflict));
    run(&fixture, "repo", &sequence(SequenceAction::Abort)).unwrap();
    assert_eq!(everything(&fixture), before);

    assert_eq!(refusal(&fixture, &write), Ok(GitErrorCode::Conflict));
    for content in ["2\n", "1\n"] {
        let resume = sequence(SequenceAction::Continue);
        assert_eq!(
            refusal(&fixture, &resume),
            Ok(GitErrorCode::UnmergedChanges)
        );
        fixture.write("repo/a.txt", content);
        fixture.git("repo", &["add", "a.txt"]);
        let resumed = run(&fixture, "repo", &resume).map_err(|error| error.git_error_code);
        let stops = content == "2\n";
        assert_eq!(resumed.is_err(), stops, "{resumed:?}");
    }
    assert_eq!(subjects(&fixture, &base), ["second", "one", "three"]);
    assert_eq!(fixture.git("repo", &["show", "HEAD:a.txt"]), "1\n");
    let ended = everything(&fixture);
    assert!(is_clean(&ended), "{ended:?}");
}

#[test]
fn a_rewrite_that_does_not_fit_the_history_changes_nothing() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let base = commit(&fixture, "a.txt", "0\n", "base");
    fixture.git("repo", &["checkout", "-q", "-b", "topic"]);
    commit(&fixture, "t.txt", "t\n", "on topic");
    fixture.git("repo", &["checkout", "-q", "main"]);
    let first = commit(&fixture, "a.txt", "1\n", "first");
    fixture.git("repo", &["merge", "-q", "--no-edit", "topic"]);
    let merged = commit(&fixture, "b.txt", "2\n", "after the merge");
    let last = commit(&fixture, "c.txt", "3\n", "last");
    fixture.write("repo/a.txt", "uncommitted\n");
    let merge = fixture.commit_of("repo", "HEAD~2");
    let before = everything(&fixture);
    let pick = RewriteAction::Pick;
    let reword = || RewriteAction::Reword(message("another"));
    for (base, steps, code) in [
        // A merge that the rebase would take apart, and what is not there to be rewritten.
        (
            Some(&base),
            vec![(first.as_str(), reword())],
            Ok(GitErrorCode::MergeCommitInRange),
        ),
        (
            Some(&merge),
            vec![(&last, reword())],
            Err(ErrorCode::StaleRevision),
        ),
        (
            Some(&first),
            vec![(&merged, reword())],
            Ok(GitErrorCode::MergeCommitInRange),
        ),
        (
            Some(&merge),
            vec![(&merged, RewriteAction::Fixup), (&last, pick.clone())],
            Err(ErrorCode::InvalidRequest),
        ),
        (
            Some(&merge),
            vec![(&merged, reword())],
            Ok(GitErrorCode::DirtyWorkTree),
        ),
    ] {
        let write = rewrite(&last, base.map(String::as_str), &steps, false);
        assert_eq!(refusal(&fixture, &write), code, "{write:?}");
        assert_eq!(everything(&fixture), before, "{write:?}");
    }

    // Steps that change nothing are no rewrite, and need no clean working tree.
    let same = [(merged.as_str(), pick.clone()), (&last, pick)];
    let write = rewrite(&last, Some(&merge), &same, false);
    run(&fixture, "repo", &write).unwrap();
    assert_eq!(everything(&fixture), before);
    let none = [
        (merged.as_str(), RewriteAction::Drop),
        (&last, RewriteAction::Drop),
    ];
    run(&fixture, "repo", &rewrite(&last, Some(&merge), &none, true)).unwrap();
    assert_eq!(fixture.commit_of("repo", "HEAD"), merge);
    assert_eq!(fixture.git("repo", &["diff", "--name-only"]), "a.txt\n");
}
