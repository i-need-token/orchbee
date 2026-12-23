//! `git.graph` read as a Client reads it. A whole graph holds exactly the commits, parents and times
//! Git lists for what the answer names, whatever shape the history has, and a difference joined to
//! the answer it starts from gives exactly what a whole graph then gives.

use super::{
    super::{
        command,
        graph::{Memory, Query, Source, content},
    },
    fixture::Fixture,
};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::Mutex,
};

/// A commit's parents, `None` for one the answer does not reach, and its time in seconds.
type Commit = (Vec<Option<String>>, i64);

/// What a Client holds of a repository's history.
#[derive(Clone, Debug, PartialEq)]
struct Held {
    commits: BTreeMap<String, Commit>,
    /// By name.
    references: BTreeMap<String, Value>,
    /// What every answer carries whole.
    rest: BTreeMap<String, Value>,
}

impl Held {
    fn of(graph: &Value) -> Self {
        assert_eq!(graph["kind"], "graph");
        Self {
            commits: commits(graph),
            references: references(graph),
            rest: rest(graph),
        }
    }

    fn state(&self) -> &str {
        self.rest["state"].as_str().unwrap()
    }

    /// This with `changes` taken in: what nothing names any more is gone, as the protocol says.
    fn joined(mut self, changes: &Value) -> Self {
        assert_eq!(changes["kind"], "changes");
        assert_eq!(changes["base"], self.state());
        self.commits.extend(commits(changes));
        for name in changes["removed"].as_array().unwrap() {
            assert!(self.references.remove(name.as_str().unwrap()).is_some());
        }
        self.references.extend(references(changes));
        self.rest = rest(changes);

        let mut reached = BTreeSet::new();
        let mut next = self.tips();
        while let Some(commit) = next.pop() {
            if let Some((parents, _)) = self.commits.get(&commit)
                && reached.insert(commit)
            {
                next.extend(parents.iter().flatten().cloned());
            }
        }
        self.commits.retain(|commit, _| reached.contains(commit));
        for (parents, _) in self.commits.values_mut() {
            for parent in parents {
                *parent = parent.take().filter(|parent| reached.contains(parent));
            }
        }
        self
    }

    /// The commits the answer names.
    fn tips(&self) -> Vec<String> {
        let references = self.references.values().map(|named| &named["commit"]);
        let stashes = self.rest["stashes"].as_array().unwrap();
        references
            .chain(stashes.iter().map(|stash| &stash["base"]))
            .chain([&self.rest["head"]["commit"]])
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect()
    }
}

/// The answer's commits, each parent found by its distance from the child's row.
fn commits(answer: &Value) -> BTreeMap<String, Commit> {
    let times = answer["times"].as_array().unwrap();
    let names = answer["names"].as_str().unwrap();
    let digits = names.len().checked_div(times.len()).unwrap_or(0);
    let name = |row: i64| {
        let at = usize::try_from(row).unwrap() * digits;
        names[at..at + digits].to_owned()
    };
    let mut time = 0;
    let mut commits = BTreeMap::new();
    let parents = answer["parents"].as_array().unwrap();
    assert_eq!(parents.len(), times.len());
    for ((row, parents), since) in (0..).zip(parents).zip(times) {
        time += since.as_i64().unwrap();
        let parent = |told: &Value| match told {
            Value::Number(distance) => Some(name(row + distance.as_i64().unwrap())),
            Value::String(name) => Some(name.clone()),
            other => {
                assert!(other.is_null());
                None
            }
        };
        let parents = match parents {
            none if *none == json!(0) => Vec::new(),
            Value::Array(several) => several.iter().map(parent).collect(),
            one => vec![parent(one)],
        };
        assert!(commits.insert(name(row), (parents, time)).is_none());
    }
    commits
}

fn references(answer: &Value) -> BTreeMap<String, Value> {
    let listed = answer["refs"].as_array().unwrap();
    listed
        .iter()
        .map(|named| (named["name"].as_str().unwrap().to_owned(), named.clone()))
        .collect()
}

fn rest(answer: &Value) -> BTreeMap<String, Value> {
    [
        "state",
        "head",
        "refsTruncated",
        "remotes",
        "stashes",
        "visited",
        "shallow",
    ]
    .into_iter()
    .map(|member| (member.to_owned(), answer[member].clone()))
    .collect()
}

/// The answer to a request for at most `commits` commits from `revisions`, by one who holds `state`.
fn read(
    (fixture, relative): (&Fixture, &str),
    memory: &Mutex<Memory>,
    (commits, revisions): (usize, &[&str]),
    state: Option<&str>,
) -> Value {
    let version = command::version(fixture.git("", &["--version"]).as_bytes()).unwrap();
    let limits = fixture.limits();
    let found = fixture.found(relative);
    let source = Source::new(&found, version, &limits, &fixture.output);
    let query = Query {
        commits,
        revisions: revisions.iter().copied().map(str::to_owned).collect(),
        state: state.map(str::to_owned),
    };
    serde_json::from_slice(&content(&source, &query, memory, 1 << 20).unwrap()).unwrap()
}

/// The whole graph, by a process that remembers no answer.
fn whole(fixture: &Fixture, relative: &str) -> Value {
    read(
        (fixture, relative),
        &Mutex::default(),
        (1_000_000, &[]),
        None,
    )
}

/// The commits that `revisions` reach, as `git log` tells them.
fn logged(fixture: &Fixture, relative: &str, revisions: &[&str]) -> BTreeMap<String, Commit> {
    let mut arguments = vec!["log", "--format=%H %ct %P"];
    arguments.extend(revisions);
    let listed = fixture.git(relative, &arguments);
    let commit = |line: &str| {
        let mut words = line.split_whitespace();
        let name = words.next().unwrap().to_owned();
        let time = words.next().unwrap().parse().unwrap();
        let parents = words.map(|parent| Some(parent.to_owned())).collect();
        (name, (parents, time))
    };
    listed.lines().map(commit).collect()
}

/// An empty commit in the repository at `relative`, dated `minutes` after the fixture's instant.
fn commit(fixture: &Fixture, relative: &str, message: &str, minutes: i64) -> String {
    let arguments = ["commit", "-q", "--allow-empty", "-m", message];
    fixture.git_at(relative, &arguments, minutes);
    fixture.commit_of(relative, "HEAD")
}

/// The wire's milliseconds of a commit made at `minutes`.
fn at(minutes: i64) -> i64 {
    (1_700_000_000 + minutes * 60) * 1000
}

#[test]
fn a_whole_graph_tells_every_shape_of_history_with_what_names_it() {
    let fixture = Fixture::new();
    let toplevel = fixture.repository("repo");
    let git = |arguments: &[&str]| fixture.git("repo", arguments);
    let first = commit(&fixture, "repo", "first", 0);
    let second = commit(&fixture, "repo", "second", 1);
    git(&["checkout", "-q", "-b", "one"]);
    let one = commit(&fixture, "repo", "one", 2);
    git(&["checkout", "-q", "-b", "two", "main"]);
    let two = commit(&fixture, "repo", "two", 3);
    git(&["checkout", "-q", "main"]);
    commit(&fixture, "repo", "third", 4);
    fixture.git_at("repo", &["merge", "-q", "-m", "octopus", "one", "two"], 5);
    let octopus = fixture.commit_of("repo", "HEAD");
    git(&["checkout", "-q", "--orphan", "other"]);
    let other = commit(&fixture, "repo", "another beginning", 6);
    // By a clock that is behind: Git lists it after its parent.
    git(&["checkout", "-q", "-b", "late", "main"]);
    let late = commit(&fixture, "repo", "late", -60);
    git(&["checkout", "-q", "main"]);

    git(&["tag", "light", &first]);
    fixture.git_at("repo", &["tag", "-a", "-m", "v1", "v1", &second], 7);
    git(&["tag", "-a", "-m", "again", "nested", "v1"]);
    git(&["tag", "of-a-tree", "main^{tree}"]);
    // More than Git writes at once.
    fixture.write("large.txt", &"large\n".repeat(100_000));
    let file = git(&["hash-object", "-w", "../large.txt"]);
    git(&["tag", "of-a-file", file.trim()]);
    let url = "https://example.invalid/repo.git";
    git(&["remote", "add", "origin", url]);
    git(&["update-ref", "refs/remotes/origin/main", &second]);
    let default = "refs/remotes/origin/main";
    git(&["symbolic-ref", "refs/remotes/origin/HEAD", default]);
    git(&["branch", "-q", "--set-upstream-to=origin/main", "main"]);
    git(&["config", "branch.one.remote", "origin"]);
    git(&["config", "branch.one.merge", "refs/heads/one"]);
    git(&["worktree", "add", "-q", "../linked", "two"]);
    fixture.write("repo/untracked.txt", "untracked\n");
    fixture.git_at("repo", &["stash", "push", "-q", "-u", "-m", "half done"], 8);

    let memory = Mutex::default();
    let graph = read((&fixture, "repo"), &memory, (1_000_000, &[]), None);
    let everything = ["--branches", "--remotes", "--tags", "HEAD", "stash@{0}^"];
    assert_eq!(commits(&graph), logged(&fixture, "repo", &everything));
    let names = graph["names"].as_str().unwrap();
    assert!(names.find(&octopus) < names.find(&late), "a parent above");
    assert_eq!(
        graph["head"],
        json!({"branch": "refs/heads/main", "commit": octopus})
    );
    assert_eq!(
        graph["refs"],
        json!([
            {"name": "refs/heads/late", "commit": late, "time": at(-60)},
            {
                "name": "refs/heads/main", "commit": octopus, "time": at(5),
                "upstream": default, "worktree": toplevel,
            },
            {"name": "refs/heads/one", "commit": one, "time": at(2), "gone": true},
            {"name": "refs/heads/other", "commit": other, "time": at(6)},
            {
                "name": "refs/heads/two", "commit": two, "time": at(3),
                "worktree": fixture.path("linked"),
            },
            {"name": default, "commit": second, "time": at(1)},
            {"name": "refs/tags/light", "commit": first, "time": at(0)},
            {
                "name": "refs/tags/nested", "commit": second, "time": at(1),
                "object": fixture.commit_of("repo", "refs/tags/nested"),
            },
            {
                "name": "refs/tags/v1", "commit": second, "time": at(1),
                "object": fixture.commit_of("repo", "refs/tags/v1"),
            },
        ])
    );
    assert_eq!(
        graph["remotes"],
        json!([{"name": "origin", "fetchUrl": url, "pushUrl": url, "head": default}])
    );
    assert_eq!(
        graph["stashes"],
        json!([{
            "index": 0,
            "commit": fixture.commit_of("repo", "stash@{0}"),
            "base": octopus,
            "time": at(8),
            "message": "On main: half done",
            "untracked": fixture.commit_of("repo", "stash@{0}^3"),
        }])
    );
    let visited = graph["visited"].as_array().unwrap();
    let visited = visited.iter().map(|visit| visit["name"].as_str().unwrap());
    assert_eq!(
        visited.collect::<Vec<_>>(),
        ["main", "late", "other", "two", "one"].map(|name| format!("refs/heads/{name}"))
    );
    assert_eq!(
        [&graph["refsTruncated"], &graph["more"], &graph["shallow"]],
        [&json!(false); 3]
    );

    let state = graph["state"].as_str();
    assert_eq!(
        read((&fixture, "repo"), &memory, (1_000_000, &[]), state),
        json!({"kind": "unchanged"})
    );

    // A reference whose commit is gone leaves the others to show.
    fixture.write("repo/.git/refs/heads/lost", &"1".repeat(40));
    let others = read((&fixture, "repo"), &memory, (1_000_000, &[]), None);
    assert_eq!(references(&others), references(&graph));
    assert_eq!(commits(&others), commits(&graph));
}

#[test]
fn a_graph_ends_where_the_request_or_the_repository_ends_it() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let memory = Mutex::default();
    let unborn = read((&fixture, "repo"), &memory, (10, &[]), None);
    assert_eq!(unborn["head"], json!({"branch": "refs/heads/main"}));
    assert_eq!(
        [&unborn["names"], &unborn["refs"]],
        [&json!(""), &json!([])]
    );

    let first = commit(&fixture, "repo", "first", 0);
    let second = commit(&fixture, "repo", "second", 1);
    fixture.git("repo", &["branch", "before"]);
    let third = commit(&fixture, "repo", "third", 2);
    let bounded = read((&fixture, "repo"), &memory, (2, &[]), None);
    assert_eq!(bounded["more"], true);
    let expected = [
        (third.clone(), (vec![Some(second.clone())], at(2) / 1000)),
        (second.clone(), (vec![None], at(1) / 1000)),
    ];
    assert_eq!(commits(&bounded), BTreeMap::from(expected));

    fixture.git("repo", &["checkout", "-q", "--detach", &third]);
    let revisions = ["refs/heads/before", "refs/heads/missing"];
    let named = read((&fixture, "repo"), &memory, (10, &revisions), None);
    assert_eq!(named["head"], json!({"commit": third}));
    assert_eq!(commits(&named), logged(&fixture, "repo", &[&second]));

    let url = format!("file:///{}", fixture.path("repo").replace('\\', "/"));
    fixture.git("", &["clone", "-q", "--depth=2", &url, "shallow"]);
    let shallow = whole(&fixture, "shallow");
    assert_eq!([&shallow["shallow"], &shallow["more"]], [true, false]);
    let edge = commits(&shallow);
    assert_eq!(edge.keys().len(), 2);
    assert!(edge[&second].0.is_empty() && !edge.contains_key(&first));

    fixture.git(
        "",
        &["init", "-q", "-b", "main", "--object-format=sha256", "long"],
    );
    fixture.configure("long");
    commit(&fixture, "long", "first", 0);
    let long = commit(&fixture, "long", "second", 1);
    assert_eq!(long.len(), 64);
    assert_eq!(
        commits(&whole(&fixture, "long")),
        logged(&fixture, "long", &["HEAD"])
    );
}

#[test]
fn a_difference_joined_to_an_earlier_answer_is_the_whole_graph() {
    let fixture = Fixture::new();
    fixture.repository("repo");
    let git = |arguments: &[&str]| fixture.git("repo", arguments);
    commit(&fixture, "repo", "first", 0);
    commit(&fixture, "repo", "second", 1);
    git(&["checkout", "-q", "-b", "topic", "HEAD~1"]);
    commit(&fixture, "repo", "on topic", 2);
    git(&["branch", "abandoned"]);
    fixture.git_at(
        "repo",
        &["commit", "-q", "--amend", "--allow-empty", "-m", "better"],
        3,
    );
    git(&["checkout", "-q", "main"]);
    fixture.git("", &["clone", "-q", "repo", "elsewhere"]);
    fixture.configure("elsewhere");
    commit(&fixture, "elsewhere", "by someone else", 4);

    let memory = Mutex::default();
    let ask = |state: Option<&str>| read((&fixture, "repo"), &memory, (1_000_000, &[]), state);
    let start = Held::of(&ask(None));
    let mut held = start.clone();
    let steps: [(&str, &dyn Fn()); 6] = [
        ("a commit", &|| {
            commit(&fixture, "repo", "third", 5);
        }),
        ("a fetch", &|| {
            git(&["fetch", "-q", "../elsewhere", "main:refs/remotes/mate/main"]);
        }),
        ("a deleted branch", &|| {
            git(&["branch", "-q", "-D", "abandoned"]);
        }),
        ("an amend", &|| {
            let message = ["commit", "-q", "--amend", "--allow-empty", "-m", "3"];
            fixture.git_at("repo", &message, 6);
        }),
        ("a rebase", &|| {
            fixture.git_at("repo", &["rebase", "-q", "main", "topic"], 7);
        }),
        ("a tag, a stash and a detached HEAD", &|| {
            fixture.git_at("repo", &["tag", "-a", "-m", "v1", "v1"], 8);
            fixture.write("repo/file", "untracked\n");
            fixture.git_at("repo", &["stash", "push", "-q", "-u"], 9);
            git(&["checkout", "-q", "--detach", "mate/main"]);
        }),
    ];
    for (step, change) in steps {
        change();
        held = held.clone().joined(&ask(Some(held.state())));
        assert_eq!(held, Held::of(&whole(&fixture, "repo")), "{step}");
    }
    // Several steps at once, from an answer that others followed meanwhile.
    assert_eq!(start.clone().joined(&ask(Some(start.state()))), held);

    // Git no longer has a commit that answer listed, so it cannot tell what is new since.
    git(&[
        "-c",
        "gc.reflogExpire=now",
        "-c",
        "gc.reflogExpireUnreachable=now",
        "gc",
        "-q",
        "--prune=now",
    ]);
    commit(&fixture, "repo", "after", 10);
    assert_eq!(
        Held::of(&ask(Some(start.state()))),
        Held::of(&whole(&fixture, "repo"))
    );
}
