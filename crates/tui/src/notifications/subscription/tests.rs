use super::*;
use orchbee_workbench_protocol::NotificationSound;

#[test]
fn ui_handoff_is_once_and_an_intervening_modal_discards_the_message() {
    let listener = Subscription {
        source: None,
        state: Mutex::default(),
    };
    let message = Notification::normalize(
        "title",
        None,
        orchbee_workbench_protocol::NotificationPosition::TopRight,
        NotificationSound::None,
    )
    .unwrap();
    listener.state.lock().unwrap().message = Some(message.clone());
    assert_eq!(listener.poll(true), Some(message.clone()));
    assert_eq!(listener.poll(true), None);
    listener.state.lock().unwrap().message = Some(message);
    assert_eq!(listener.poll(false), None);
    assert_eq!(listener.poll(true), None);
}
