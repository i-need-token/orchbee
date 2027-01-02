// What the repositories in reach offer is worked out here for the native Clients and mirrored in
// TypeScript for the GUI; both read this corpus, so the same branch opens alike everywhere.
use orchbee_workbench_protocol::{
    SurveyedRepository, WorkbenchDirectoryPath, branch_choices, stands_in_repository,
    workspace_worktrees, worktrees_share_folder,
};
use serde_json::{Value, json};

#[test]
fn repositories_in_reach_offer_the_shared_choices() {
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/worktree-choices-conformance-v1.json"
    ))
    .unwrap();
    let survey = |case: &Value| -> Vec<SurveyedRepository> {
        let name = case["survey"].as_str().unwrap();
        serde_json::from_value(corpus["surveys"][name].clone()).unwrap()
    };
    let path = |case: &Value, field: &str| {
        WorkbenchDirectoryPath::parse(case[field].as_str().unwrap()).unwrap()
    };
    for case in corpus["branchChoices"].as_array().unwrap() {
        let choices = json!(branch_choices(&survey(case)));
        assert_eq!(choices, case["choices"], "{}", case["name"]);
    }
    for case in corpus["workspaceWorktrees"].as_array().unwrap() {
        let worktrees = json!(workspace_worktrees(&survey(case), &path(case, "directory")));
        assert_eq!(worktrees, case["worktrees"], "{}", case["name"]);
    }
    for case in corpus["sharedFolders"].as_array().unwrap() {
        let shared = json!(worktrees_share_folder(&survey(case), &path(case, "source")));
        assert_eq!(shared, case["shared"], "{}", case["name"]);
    }
    for case in corpus["stoodIn"].as_array().unwrap() {
        let stands = json!(stands_in_repository(&survey(case), &path(case, "source")));
        assert_eq!(stands, case["stands"], "{}", case["name"]);
    }
}
