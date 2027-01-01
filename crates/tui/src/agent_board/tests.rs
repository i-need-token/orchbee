//! Picker owner unit tests: the draw lifecycle's admission, suspension and refusal, and the
//! painted-verdict gate on controls.

use super::*;

fn opened() -> AgentBoard {
    let mut board = AgentBoard::new(true);
    board.open_picker(None, false, Default::default());
    board.install_start_catalog_t(&["codex"]);
    board
}

fn presented(board: &AgentBoard, visible_rows: usize) -> AgentBoardDraw {
    AgentBoardDraw::Presented(
        board
            .actual_draw(visible_rows)
            .expect("the open picker has a non-empty viewport"),
    )
}

fn shown_rows(board: &AgentBoard) -> Option<usize> {
    board.shown.as_ref().map(AgentBoardActualDraw::visible_rows)
}

#[test]
fn draw_lifecycle_retains_an_admitted_picker_across_cover_and_geometry_block() {
    let mut board = opened();
    let episode = board.episode();
    assert!(board.owns_input());
    assert_eq!(board.presentation, PresentationPhase::Pending);
    assert!(!board.interactive());

    let first = presented(&board, 4);
    board.settle_draw(Some(first));
    assert_eq!(board.presentation, PresentationPhase::Admitted);
    assert!(board.interactive());
    assert!(board.owns_input());
    assert_eq!(shown_rows(&board), Some(4));

    assert_eq!(board.settle_draw(None), None);
    assert!(board.is_open());
    assert_eq!(board.episode(), episode);
    assert_eq!(board.presentation, PresentationPhase::Admitted);
    assert!(!board.interactive(), "covered draw proof is revoked");

    let uncovered = presented(&board, 4);
    board.settle_draw(Some(uncovered));
    assert!(board.interactive());
    assert_eq!(
        board.settle_draw(Some(AgentBoardDraw::NotPresented(episode))),
        Some(GeometrySettlement::Suspended)
    );
    assert!(board.is_open());
    assert_eq!(board.episode(), episode);
    assert_eq!(board.presentation, PresentationPhase::Suspended);
    assert!(!board.interactive());

    let resumed = presented(&board, 2);
    board.settle_draw(Some(resumed));
    assert_eq!(board.presentation, PresentationPhase::Admitted);
    assert!(board.interactive());
    assert_eq!(shown_rows(&board), Some(2));
}

#[test]
fn first_geometry_block_refuses_and_a_stale_episode_cannot_reopen() {
    let mut board = opened();
    let refused = board.episode();
    let stale_presented = presented(&board, 1);
    assert_eq!(
        board.settle_draw(Some(AgentBoardDraw::NotPresented(refused))),
        Some(GeometrySettlement::Refused)
    );
    assert!(!board.is_open());
    assert!(!board.owns_input());

    board.open_picker(None, false, Default::default());
    let replacement = board.episode();
    assert_ne!(replacement, refused);
    assert_eq!(
        board.settle_draw(Some(stale_presented)),
        None,
        "late paint from the refused episode is ignored"
    );
    assert_eq!(board.episode(), replacement);
    assert_eq!(board.presentation, PresentationPhase::Pending);
    assert!(!board.interactive());
}

#[test]
fn covered_picker_rejects_painted_control_activation() {
    let mut board = opened();
    let draw = board.actual_draw(4).unwrap();
    let place = draw.control_target(AgentBoardControl::Place);
    let before = board.picker().unwrap().place().clone();
    board.settle_draw(Some(AgentBoardDraw::Presented(draw)));
    board.settle_draw(None);

    assert!(!board.drawn(&place));
    assert_eq!(board.picker_control(&place), picker::PickerOutcome::Handled);
    assert_eq!(
        board.picker().unwrap().place(),
        &before,
        "a hidden control acts on nothing"
    );
}
