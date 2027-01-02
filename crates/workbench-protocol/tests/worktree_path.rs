// The Worktree path rule is mirrored in TypeScript for the GUI's previews; both implementations
// consume this corpus so a preview never names another folder than the Server creates.
use orchbee_workbench_protocol::{
    DEFAULT_WORKTREE_PATH, WorkbenchDirectoryPath, WorktreePathPattern, worktree_folder_name,
};
use serde_json::Value;

fn corpus() -> Value {
    serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/worktree-path-conformance-v1.json"
    ))
    .unwrap()
}

fn text<'a>(case: &'a Value, field: &str) -> &'a str {
    case[field].as_str().unwrap()
}

#[test]
fn patterns_are_admitted_by_the_shared_grammar() {
    let corpus = corpus();
    assert_eq!(text(&corpus, "defaultPattern"), DEFAULT_WORKTREE_PATH);
    for pattern in corpus["validPatterns"].as_array().unwrap() {
        let pattern = pattern.as_str().unwrap();
        assert_eq!(
            WorktreePathPattern::parse(pattern).unwrap().as_str(),
            pattern
        );
    }
    for case in corpus["invalidPatterns"].as_array().unwrap() {
        assert_eq!(
            WorktreePathPattern::parse(text(case, "pattern"))
                .unwrap_err()
                .reason(),
            text(case, "reason"),
            "{case}"
        );
    }
}

#[test]
fn branches_take_the_shared_folder_names() {
    for case in corpus()["folderNames"].as_array().unwrap() {
        assert_eq!(
            worktree_folder_name(text(case, "branch")),
            text(case, "folder"),
            "{case}"
        );
    }
}

#[test]
fn patterns_resolve_to_the_shared_destinations() {
    let corpus = corpus();
    for case in corpus["resolutions"].as_array().unwrap() {
        let root = WorkbenchDirectoryPath::parse(text(case, "repositoryRoot")).unwrap();
        let path = WorktreePathPattern::parse(text(case, "pattern"))
            .unwrap()
            .resolve(&root, text(case, "branch"))
            .unwrap();
        assert_eq!(path.as_str(), text(case, "path"), "{case}");
    }
    for case in corpus["unresolvable"].as_array().unwrap() {
        let root = WorkbenchDirectoryPath::parse(text(case, "repositoryRoot")).unwrap();
        assert!(
            WorktreePathPattern::parse(text(case, "pattern"))
                .unwrap()
                .resolve(&root, text(case, "branch"))
                .is_err(),
            "{case}"
        );
    }
}

#[test]
fn the_folder_of_several_repositories_takes_the_group_s_name() {
    for case in corpus()["groups"].as_array().unwrap() {
        let root = WorkbenchDirectoryPath::parse(text(case, "repositoryRoot")).unwrap();
        let pattern = WorktreePathPattern::parse(text(case, "pattern")).unwrap();
        let path = pattern
            .resolve_group(&root, text(case, "group"), text(case, "branch"))
            .unwrap();
        assert_eq!(path.as_str(), text(case, "path"), "{case}");
        assert_eq!(
            pattern.group_example(&root, text(case, "group"), Some(text(case, "branch"))),
            Some(text(case, "path").to_owned()),
            "{case}"
        );
    }
}

#[test]
fn a_worktrees_directory_folder_stands_for_repository_and_branch_folders_under_it() {
    for (directory, pattern, folder) in [
        (
            r"C:\Users\me\worktrees\",
            r"C:\Users\me\worktrees\{repo}\{branch}",
            r"C:\Users\me\worktrees",
        ),
        ("C:/trees", "C:/trees/{repo}/{branch}", "C:/trees"),
        (
            "/home/me/trees",
            "/home/me/trees/{repo}/{branch}",
            "/home/me/trees",
        ),
        ("/", "/{repo}/{branch}", "/"),
        ("C:/", "C:/{repo}/{branch}", "C:/"),
    ] {
        let directory = WorkbenchDirectoryPath::parse(directory).unwrap();
        let under = WorktreePathPattern::under(&directory).unwrap();
        assert_eq!(under.as_str(), pattern);
        // The sealed `worktreesDirectory` an earlier peer reads states the same folder.
        assert_eq!(under.folder().unwrap().as_str(), folder, "{pattern}");
    }
    for pattern in [
        DEFAULT_WORKTREE_PATH,
        "~/trees/{repo}/{branch}",
        "C:/trees/{branch}",
        "C:/trees/{branch}/{repo}",
        r"C:/trees/{repo}\{branch}",
        "/{repo}/trees/{repo}/{branch}",
    ] {
        assert_eq!(
            WorktreePathPattern::parse(pattern).unwrap().folder(),
            None,
            "{pattern}"
        );
    }
}

#[test]
fn pages_show_the_shared_patterns_and_examples() {
    let corpus = corpus();
    for case in corpus["directories"].as_array().unwrap() {
        let pattern =
            WorktreePathPattern::for_directory(text(case, "folder"), case["settingsFile"].as_str());
        assert_eq!(
            pattern.as_ref().map(WorktreePathPattern::as_str),
            case["pattern"].as_str(),
            "{case}"
        );
    }
    for case in corpus["examples"].as_array().unwrap() {
        let root = WorkbenchDirectoryPath::parse(text(case, "repositoryRoot")).unwrap();
        // A null branch is a preview before one is named.
        let example = WorktreePathPattern::parse(text(case, "pattern"))
            .unwrap()
            .example(&root, case["branch"].as_str());
        assert_eq!(example.as_deref(), case["example"].as_str(), "{case}");
    }
}
