//! What a graph's view asks of single commits, against the dated repository of the history tests:
//! a commit and a tag read as Git holds them, a search meets every condition it was given and takes
//! none for an option, and a comparison is of the two commits themselves.

use super::{
    super::{
        commits::{Annotation, Search, Summary, details, find, summaries, tag},
        errors::GitError,
        history::{ChangeKind, CompareQuery, Statistics, compare},
    },
    history::{history, version},
};
use orchbee_files_protocol::ErrorCode;

fn refusal<T: std::fmt::Debug>(read: Result<T, GitError>) -> ErrorCode {
    read.unwrap_err().code
}

#[test]
fn commits_and_tags_read_as_git_holds_them() {
    let history = history();
    let fixture = &history.fixture;
    let (repository, limits) = (fixture.found("repo"), fixture.limits());
    let (version, output) = (version(fixture), &fixture.output);
    let unknown = "1".repeat(40);

    let names = [&history.m, &unknown, &history.b].map(String::clone);
    let read = summaries(&repository, version, &names, true, &limits, output).unwrap();
    let summary = |commit: &String, minutes: i64, subject: &str, body| Summary {
        commit: commit.clone(),
        author_name: "Orchbee Fixture".to_owned(),
        author_email: "fixture@example.invalid".to_owned(),
        author_time: 1_700_000_000 + minutes * 60,
        commit_time: 1_700_000_000 + minutes * 60,
        subject: subject.to_owned(),
        body,
        // The merge's against its first parent, and the rename's.
        statistics: Some(Statistics {
            files: 1,
            insertions: 1,
            deletions: 0,
        }),
    };
    assert_eq!(
        read.commits,
        [
            (0, summary(&history.m, 4, "merge", false)),
            (2, summary(&history.b, 1, "rename", true)),
        ]
    );
    assert_eq!(read.settled, 3);

    let note = ["notes", "add", "-m", "seen", &history.b];
    fixture.git("repo", &note);
    let read = |commit| details(&repository, version, commit, &limits, output);
    let described = read(&history.b).unwrap();
    assert_eq!(described.parents, [history.a.as_str()]);
    assert_eq!(described.message, "rename\n\nwith a body");
    assert_eq!(described.notes.as_deref(), Some("seen"));
    assert_eq!(described.commit_time, 1_700_000_060);
    assert_eq!(
        described.statistics.map(|changed| changed.insertions),
        Some(1)
    );
    assert_eq!(read(&history.m).unwrap().parents.len(), 2);
    assert_eq!(refusal(read(&unknown)), ErrorCode::NotFound);

    let message = "Second\n\nwith a body";
    let annotated = ["tag", "-a", "-m", message, "series/v2", &history.m];
    fixture.git_at("repo", &annotated, 9);
    let read = |name| tag(&repository, name, &limits, output);
    let second = read("refs/tags/series/v2").unwrap();
    assert_eq!(second.commit, history.m);
    assert_eq!(second.object, fixture.commit_of("repo", "series/v2"));
    assert_eq!(
        second.annotation,
        Some(Annotation {
            tagger_name: "Orchbee Fixture".to_owned(),
            tagger_email: "fixture@example.invalid".to_owned(),
            time: Some(1_700_000_540),
            message: message.to_owned(),
            message_cut: false,
        })
    );
    let first = read("refs/tags/v1").unwrap();
    assert_eq!((first.commit, first.annotation), (history.b.clone(), None));
    // A folder of tags is no tag.
    assert_eq!(refusal(read("refs/tags/series")), ErrorCode::NotFound);
}

#[test]
fn a_search_meets_every_condition_and_takes_none_for_an_option() {
    let history = history();
    let fixture = &history.fixture;
    let (repository, limits) = (fixture.found("repo"), fixture.limits());
    let [a, b, c, d, e, m] = [
        &history.a, &history.b, &history.c, &history.d, &history.e, &history.m,
    ];
    let all = Search {
        limit: 100,
        ..Search::default()
    };
    let text = |text: &str| Search {
        text: Some(text.to_owned()),
        ..all.clone()
    };
    let path = |path: &str| Search {
        path: Some(path.to_owned()),
        ..all.clone()
    };
    let quick = |part: &str| Search {
        quick: true,
        ..path(part)
    };
    let search = |search: &Search| find(&repository, search, &limits, &fixture.output);
    for (asked, found) in [
        (all.clone(), vec![e, m, d, c, b, a]),
        (text("SIDE"), vec![c]),
        (
            Search {
                case_sensitive: true,
                ..text("SIDE")
            },
            vec![],
        ),
        (text("^(four|side)$"), vec![]),
        (
            Search {
                regex: true,
                ..text("^(four|side)$")
            },
            vec![d, c],
        ),
        (text("--all"), vec![]),
        (
            Search {
                author: Some("FIXTURE@".to_owned()),
                since: Some(1_700_000_060_000),
                until: Some(1_700_000_180_999),
                ..all.clone()
            },
            vec![d, c, b],
        ),
        (path(&fixture.path("repo/c.txt")), vec![c]),
        (path("/c.txt"), vec![c]),
        (path("/txt"), vec![]),
        (path("B.T"), vec![d, b]),
        (
            Search {
                case_sensitive: true,
                ..path("B.T")
            },
            vec![],
        ),
        // A rename took the first away, and the last is on another branch.
        (path("a.txt"), vec![b, a]),
        (path("*.txt"), vec![e, m, d, c, b, a]),
        (quick("/c.txt"), vec![c]),
        (quick("B.T"), vec![d, b]),
        (quick("a.txt"), vec![]),
        (quick("*.txt"), vec![m, d, c, b]),
        (
            Search {
                revisions: vec!["other".to_owned()],
                ..all.clone()
            },
            vec![e, a],
        ),
    ] {
        let page = search(&asked).unwrap().value;
        let found = found.into_iter().cloned().collect::<Vec<_>>();
        assert_eq!(page, (found, false), "{asked:?}");
    }
    let page = |skip| Search {
        limit: 4,
        skip,
        ..all.clone()
    };
    let first = [e, m, d, c].map(String::clone).to_vec();
    assert_eq!(search(&page(0)).unwrap().value, (first, true));
    let second = [b, a].map(String::clone).to_vec();
    assert_eq!(search(&page(4)).unwrap().value, (second, false));
    let option = Search {
        revisions: vec!["--output=file".to_owned()],
        ..all.clone()
    };
    assert_eq!(refusal(search(&option)), ErrorCode::InvalidRequest);

    // What means something to Git's matching is the name's own, before and after the file is gone.
    fixture.write("repo/pages/[id].txt", "page\n");
    fixture.write("repo/pages/i.txt", "other\n");
    fixture.git("repo", &["add", "pages"]);
    fixture.git_at("repo", &["commit", "-q", "-m", "pages"], 10);
    let added = fixture.commit_of("repo", "HEAD");
    fixture.write("repo/pages/i.txt", "changed\n");
    fixture.git_at("repo", &["commit", "-q", "-a", "-m", "change"], 11);
    let changed = fixture.commit_of("repo", "HEAD");
    let found = |asked: Search| search(&asked).unwrap().value.0;
    assert_eq!(found(quick("[ID]")), [added.as_str()]);
    assert_eq!(found(quick("page")), [changed.as_str(), &added]);
    fixture.git("repo", &["rm", "-q", "-r", "pages"]);
    fixture.git_at("repo", &["commit", "-q", "-m", "gone"], 12);
    let gone = fixture.commit_of("repo", "HEAD");
    assert_eq!(found(path("[ID]")), [gone, added]);
}

#[test]
fn a_comparison_is_of_the_two_commits_themselves() {
    let history = history();
    let fixture = &history.fixture;
    let (repository, limits) = (fixture.found("repo"), fixture.limits());
    let differs = |from: Option<&String>, to: Option<&String>| {
        let query = CompareQuery {
            from: from.cloned(),
            to: to.cloned(),
        };
        let listed = compare(&repository, &query, &limits, &fixture.output).unwrap();
        let mut listed = listed
            .into_iter()
            .map(|change| (change.path, change.kind, change.insertions))
            .collect::<Vec<_>>();
        listed.sort_by(|one, other| one.0.cmp(&other.0));
        listed
    };
    let [file, side] = ["repo/b.txt", "repo/c.txt"].map(|path| fixture.path(path));
    // Neither is the other's ancestor, and what the first alone has is gone in the second.
    assert_eq!(
        differs(Some(&history.c), Some(&history.d)),
        [
            (file.clone(), ChangeKind::Modified, Some(1)),
            (side.clone(), ChangeKind::Deleted, Some(0)),
        ]
    );
    assert_eq!(
        differs(None, Some(&history.a)),
        [(fixture.path("repo/a.txt"), ChangeKind::Added, Some(2))]
    );
    fixture.write("repo/b.txt", "uncommitted\n");
    assert_eq!(
        differs(Some(&history.d), None),
        [
            (file.clone(), ChangeKind::Modified, Some(1)),
            (side.clone(), ChangeKind::Added, Some(1)),
        ]
    );
    assert_eq!(
        differs(None, None),
        [
            (file, ChangeKind::Added, Some(1)),
            (side, ChangeKind::Added, Some(1)),
        ]
    );
}
