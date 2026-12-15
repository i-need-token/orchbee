use super::{HitLayer, HitMapBuilder, HitTarget};
use ratatui::layout::Rect;

#[test]
fn a_surface_takes_the_presses_on_what_the_frame_recorded_beneath_it() {
    let mut hits = HitMapBuilder::new();
    hits.record(
        HitLayer::Foreground,
        Rect::new(0, 0, 20, 10),
        HitTarget::SessionsButton,
    );
    hits.occlude(Rect::new(5, 2, 6, 4));
    hits.record(
        HitLayer::Foreground,
        Rect::new(5, 2, 3, 1),
        HitTarget::SessionStartButton,
    );
    let map = hits.finish();
    assert_eq!(
        map.hit_target_at(6, 2),
        Some(&HitTarget::SessionStartButton)
    );
    // A cell of the surface where it recorded nothing reaches nothing beneath it.
    assert_eq!(map.hit_target_at(9, 4), None);
    assert_eq!(map.hit_target_at(1, 1), Some(&HitTarget::SessionsButton));
    assert_eq!(map.hit_target_at(11, 2), Some(&HitTarget::SessionsButton));
}
