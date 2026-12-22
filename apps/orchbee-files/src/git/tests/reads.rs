//! The reads answer as VS Code's Git extension reads: only a positive pattern ignores a path,
//! references carry their upstream until it is gone and tags their peeled commit, remotes take
//! their first URLs, references with details list the newest commits first, and reference pages
//! stay within their bounds. A commit's message starts with
//! what Git left for a merge or a squash, or else the template. A show reads each version
//! through the repository's textconv filter, and a reference that moved reads its new content; of a
//! submodule it reads the commit a version is at, and the diff of its change. A show of a repository
//! its Workspace does not display runs nothing that repository configures. A show its Client gave
//! up while it waited starts no command.

use super::{
    super::{
        command,
        reads::{
            CommitTemplate, RefDetails, RefTracking, RefUpstream, Remote, check_ignore,
            commit_template, refs, user_config,
        },
        show::{self, Reference, Shows, Source},
    },
    fixture::Fixture,
};
use orchbee_files_protocol::{ErrorCode, RefKind};
use std::{
    collections::HashSet,
    fs,
    sync::{Mutex, atomic::Ordering},
};

fn version(fixture: &Fixture) -> (u32, u32, u32) {
    command::version(fixture.git("", &["--version"]).as_bytes()).unwrap()
}

#[test]
fn check_ignore_answers_only_what_a_positive_pattern_ignores() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fixture.write("repo/.gitignore", "*.log\n!keep.log\nbuild/\n");
    fixture.write("repo/build/out.txt", "");
    let paths = ["x.log", "keep.log", "build/out.txt", "src.rs"]
        .map(|name| fixture.path(&format!("repo/{name}")));
    let mut asked = paths.to_vec();
    asked.push(fixture.path("other.log"));

    let ignored = check_ignore(&repository, &asked, &fixture.limits(), &fixture.output).unwrap();
    assert_eq!(ignored, [paths[0].clone(), paths[2].clone()]);
    let none = check_ignore(
        &repository,
        &paths[1..2],
        &fixture.limits(),
        &fixture.output,
    );
    assert_eq!(none.unwrap(), Vec::<String>::new());
}

#[test]
fn refs_carry_upstreams_until_gone_peeled_tags_and_first_remote_urls() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fs::create_dir(fixture.path("remote.git")).unwrap();
    fixture.git("remote.git", &["init", "-q", "--bare"]);
    fixture.write("repo/file", "one");
    fixture.git("repo", &["add", "file"]);
    fixture.git("repo", &["commit", "-q", "-m", "seed"]);
    let head = fixture
        .git("repo", &["rev-parse", "HEAD"])
        .trim()
        .to_owned();
    let remote = fixture.path("remote.git");
    fixture.git("repo", &["remote", "add", "origin", &remote]);
    fixture.git("repo", &["push", "-q", "-u", "origin", "main"]);
    fixture.git("repo", &["branch", "topic"]);
    fixture.git("repo", &["push", "-q", "-u", "origin", "topic"]);
    fixture.git("repo", &["push", "-q", "origin", "--delete", "topic"]);
    fixture.git("repo", &["tag", "-a", "-m", "release", "v1"]);
    fixture.git(
        "repo",
        &["config", "--add", "remote.origin.pushurl", "first"],
    );
    fixture.git(
        "repo",
        &["config", "--add", "remote.origin.pushurl", "second"],
    );

    let page = refs(
        &repository,
        version(&fixture),
        false,
        None,
        &fixture.limits(),
        &fixture.output,
    )
    .unwrap();
    let listed = page
        .refs
        .iter()
        .map(|listed| (listed.name.as_str(), listed.kind, listed.upstream.clone()))
        .collect::<Vec<_>>();
    let tracking = RefUpstream {
        remote: "origin".to_owned(),
        name: "main".to_owned(),
    };
    assert_eq!(
        listed,
        [
            ("main", RefKind::Head, Some(tracking)),
            ("topic", RefKind::Head, None),
            ("origin/main", RefKind::RemoteHead, None),
            ("v1", RefKind::Tag, None),
        ]
    );
    assert!(page.refs.iter().all(|listed| listed.commit == head));
    assert_eq!(
        page.remotes,
        [Remote {
            name: "origin".to_owned(),
            fetch_url: Some(remote),
            push_url: Some("first".to_owned()),
        }]
    );
    assert!(page.cursor.is_none());

    let identity = user_config(&repository, &fixture.limits(), &fixture.output).unwrap();
    assert_eq!(identity.name.as_deref(), Some("Orchbee Fixture"));
}

#[test]
fn detailed_refs_list_the_newest_commit_first_with_its_facts_and_a_branch_with_its_distance() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fs::create_dir(fixture.path("remote.git")).unwrap();
    fixture.git("remote.git", &["init", "-q", "--bare"]);
    let commit = |minutes: i64| {
        let message = format!("commit {minutes}");
        fixture.git_at(
            "repo",
            &["commit", "-q", "--allow-empty", "-m", &message],
            minutes,
        );
    };
    commit(0);
    let remote = fixture.path("remote.git");
    fixture.git("repo", &["remote", "add", "origin", &remote]);
    fixture.git("repo", &["push", "-q", "-u", "origin", "main"]);
    fixture.git("repo", &["tag", "-a", "-m", "release", "v1"]);
    fixture.git("repo", &["branch", "topic", "main"]);
    fixture.git("repo", &["checkout", "-q", "topic"]);
    commit(1);
    commit(2);
    fixture.git("repo", &["branch", "-q", "-u", "origin/main"]);

    let page = refs(
        &repository,
        version(&fixture),
        true,
        None,
        &fixture.limits(),
        &fixture.output,
    )
    .unwrap();
    let details = |minutes: i64| RefDetails {
        author_name: "Orchbee Fixture".to_owned(),
        commit_time: 1_700_000_000 + minutes * 60,
        subject: format!("commit {minutes}"),
    };
    let (even, ahead) = (
        RefTracking::default(),
        RefTracking {
            ahead: 2,
            behind: 0,
        },
    );
    assert_eq!(page.refs[0].name, "topic");
    let mut listed = page
        .refs
        .into_iter()
        .map(|listed| (listed.name, listed.details, listed.tracking))
        .collect::<Vec<_>>();
    listed.sort_by(|one, other| one.0.cmp(&other.0));
    assert_eq!(
        listed,
        [
            ("main".to_owned(), Some(details(0)), Some(even)),
            ("origin/main".to_owned(), Some(details(0)), None),
            ("topic".to_owned(), Some(details(2)), Some(ahead)),
            // An annotated tag's facts are its commit's.
            ("v1".to_owned(), Some(details(0)), None),
        ]
    );
}

#[test]
fn a_commit_message_starts_with_the_rebased_commits_the_merge_message_the_squash_message_or_the_template()
 {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    let read = || commit_template(&repository, &fixture.limits(), &fixture.output).unwrap();
    assert_eq!(read(), CommitTemplate::default());

    fixture.write(
        "repo/.template",
        "# Subject

Type: 

# Why
Body
",
    );
    fixture.git("repo", &["config", "commit.template", ".template"]);
    let template = "Type: 
Body"
        .to_owned();
    let expected = CommitTemplate {
        message: template.clone(),
        template: template.clone(),
    };
    assert_eq!(read(), expected);

    fixture.write(
        "repo/.git/SQUASH_MSG",
        "Squashed commit
",
    );
    assert_eq!(read().message, "Squashed commit");
    fixture.write(
        "repo/.git/MERGE_MSG",
        "Merge branch 'topic'

# Conflicts:
#	file
",
    );
    let expected = CommitTemplate {
        message: "Merge branch 'topic'".to_owned(),
        template,
    };
    assert_eq!(read(), expected);

    let message = "Edited commit\n\n#1 stays, as in the commit";
    let commit = ["commit", "-q", "--allow-empty", "--cleanup=verbatim", "-m"];
    fixture.git("repo", &[&commit[..], &[message]].concat());
    let edited = fixture.git("repo", &["rev-parse", "HEAD"]);
    fixture.write("repo/.git/REBASE_HEAD", &edited);
    fixture.write("repo/.git/MERGE_MSG", message);
    assert_eq!(read().message, "Edited commit");
    fs::create_dir(repository.git_dir.join("rebase-merge")).unwrap();
    assert_eq!(read().message, message);
}

#[test]
fn reference_pages_cover_every_reference_once_within_their_bounds() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fixture.write("repo/file", "one");
    fixture.git("repo", &["add", "file"]);
    fixture.git("repo", &["commit", "-q", "-m", "seed"]);
    let head = fixture
        .git("repo", &["rev-parse", "HEAD"])
        .trim()
        .to_owned();
    let packed = (0..2500)
        .map(|index| {
            format!(
                "{head} refs/tags/t{index:05}
"
            )
        })
        .collect::<String>();
    fs::write(repository.git_dir.join("packed-refs"), packed).unwrap();

    let version = version(&fixture);
    let mut seen = HashSet::new();
    let mut cursor = None;
    let mut pages = 0;
    loop {
        let page = refs(
            &repository,
            version,
            false,
            cursor,
            &fixture.limits(),
            &fixture.output,
        )
        .unwrap();
        assert!(page.refs.len() <= 2000);
        assert!(page.remotes.is_empty());
        pages += 1;
        for listed in page.refs {
            assert!(seen.insert(listed.name));
        }
        match page.cursor {
            Some(next) => cursor = Some(next),
            None => break,
        }
    }
    assert_eq!(seen.len(), 2501);
    assert!(pages > 1);
}

#[test]
fn a_show_reads_each_version_through_textconv_and_follows_its_reference() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fixture.git("repo", &["config", "diff.upper.textconv", "tr a-z A-Z <"]);
    fixture.write("repo/.gitattributes", "*.txt diff=upper\n");
    fixture.write("repo/file.txt", "committed\n");
    fixture.write("repo/a name.txt", "spaced");
    fixture.git("repo", &["add", "."]);
    fixture.git("repo", &["commit", "-q", "-m", "first"]);
    let first = fixture
        .git("repo", &["rev-parse", "HEAD"])
        .trim()
        .to_owned();
    fixture.write("repo/file.txt", "staged\n");
    fixture.git("repo", &["add", "file.txt"]);

    let shows = Mutex::new(Shows::new());
    let show = |reference: Reference, name: &str, limit: u64| {
        let path = fixture.path(&format!("repo/{name}"));
        let limits = fixture.limits();
        show::content(
            &Source {
                found: &repository,
                displayed: true,
            },
            &reference,
            &path,
            &shows,
            limit,
            &limits,
            &fixture.output,
        )
        .map(|content| (*content).as_ref().to_vec())
        .map_err(|error| error.code)
    };
    assert_eq!(
        show(Reference::Head, "file.txt", 64).unwrap(),
        b"COMMITTED\n"
    );
    assert_eq!(
        show(Reference::Index, "file.txt", 6),
        Err(ErrorCode::TooLarge)
    );
    assert_eq!(show(Reference::Index, "file.txt", 64).unwrap(), b"STAGED\n");
    assert_eq!(show(Reference::Head, "a name.txt", 64).unwrap(), b"SPACED");
    let at_first = Reference::Commit(first);
    assert_eq!(
        show(at_first.clone(), "file.txt", 64).unwrap(),
        b"COMMITTED\n"
    );
    assert_eq!(
        show(Reference::Head, "missing.txt", 64),
        Err(ErrorCode::NotFound)
    );

    fixture.git("repo", &["commit", "-q", "-m", "second"]);
    assert_eq!(show(Reference::Head, "file.txt", 64).unwrap(), b"STAGED\n");
    assert_eq!(show(at_first, "file.txt", 64).unwrap(), b"COMMITTED\n");
}

#[test]
fn a_show_of_a_repository_not_displayed_runs_nothing_it_configures() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let repository = fixture.found("repo");
    fixture.write("repo/.gitattributes", "*.txt diff=upper\n");
    fixture.write("repo/file.txt", "committed\n");
    fixture.write("repo/a name.txt", "spaced");
    fixture.git("repo", &["add", "."]);
    fixture.git("repo", &["commit", "-q", "-m", "first"]);
    fixture.git("repo", &["config", "diff.upper.textconv", "tr a-z A-Z <"]);
    // Git asks a monitor only of an index written with one.
    fixture.git("repo", &["config", "core.fsmonitor", "echo >> ../asked; :"]);
    fixture.git("repo", &["update-index", "--fsmonitor"]);

    let shows = Mutex::new(Shows::new());
    let show = |displayed: bool, reference: Reference, name: &str| {
        let path = fixture.path(&format!("repo/{name}"));
        let limits = fixture.limits();
        show::content(
            &Source {
                found: &repository,
                displayed,
            },
            &reference,
            &path,
            &shows,
            64,
            &limits,
            &fixture.output,
        )
        .map(|content| (*content).as_ref().to_vec())
        .map_err(|error| error.code)
    };
    let asked = fixture.path("asked");
    let _ = fs::remove_file(&asked);
    assert_eq!(
        show(true, Reference::Index, "file.txt").unwrap(),
        b"COMMITTED\n"
    );
    assert!(fs::exists(&asked).unwrap(), "a displayed one asks it");
    fs::remove_file(&asked).unwrap();

    for reference in [Reference::Head, Reference::Index] {
        let stored = show(false, reference.clone(), "file.txt").unwrap();
        assert_eq!(stored, b"committed\n");
        assert_eq!(show(false, reference, "a name.txt").unwrap(), b"spaced");
    }
    assert_eq!(
        show(false, Reference::SubmoduleWorktree, "file.txt"),
        Err(ErrorCode::NotFound)
    );
    assert!(!fs::exists(&asked).unwrap());
}

#[test]
fn a_show_its_client_gave_up_before_its_turn_starts_no_command() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let ran = || fixture.output.lock().unwrap().read(None).text;
    let before = ran();
    let limits = fixture.limits();
    limits.cancel.store(true, Ordering::Release);
    let shown = show::content(
        &Source {
            found: &fixture.found("repo"),
            displayed: true,
        },
        &Reference::Head,
        &fixture.path("repo/file.txt"),
        &Mutex::new(Shows::new()),
        64,
        &limits,
        &fixture.output,
    );
    assert_eq!(shown.err().unwrap().code, ErrorCode::Cancelled);
    // Git Output names each command that started, a cancelled one too.
    assert_eq!(ran(), before);
}

#[test]
fn a_show_reads_the_commit_a_submodule_is_at_and_the_diff_of_its_change() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    fixture.repository("repo/libs/sub");
    let commit = |content: &str| {
        fixture.write("repo/libs/sub/file", content);
        fixture.git("repo/libs/sub", &["add", "."]);
        fixture.git("repo/libs/sub", &["commit", "-q", "-m", content]);
        let named = fixture.git("repo/libs/sub", &["rev-parse", "HEAD"]);
        format!("Subproject commit {named}")
    };
    let first = commit("one");
    fixture.git("repo", &["add", "libs/sub"]);
    fixture.git("repo", &["commit", "-q", "-m", "add"]);
    let second = commit("two");

    let repository = fixture.found("repo");
    let shows = Mutex::new(Shows::new());
    let show = |reference: Reference| {
        let path = fixture.path("repo/libs/sub");
        let limits = fixture.limits();
        let content = show::content(
            &Source {
                found: &repository,
                displayed: true,
            },
            &reference,
            &path,
            &shows,
            1024,
            &limits,
            &fixture.output,
        )
        .unwrap();
        String::from_utf8((*content).as_ref().to_vec()).unwrap()
    };
    let change = format!("-{first}+{second}");
    assert_eq!(show(Reference::Head), first);
    assert_eq!(show(Reference::SubmoduleIndex), "");
    assert!(show(Reference::SubmoduleWorktree).ends_with(&change));
    fixture.git("repo", &["add", "libs/sub"]);
    assert_eq!(show(Reference::Index), second);
    assert!(show(Reference::SubmoduleIndex).ends_with(&change));
    assert_eq!(show(Reference::SubmoduleWorktree), "");
}
