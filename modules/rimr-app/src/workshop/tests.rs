use super::*;

#[test]
fn preserves_known_results_when_the_helper_stops_mid_batch() {
    let mut batch = Batch::new([1, 2, 3, 4]);
    batch.accept(NativeEvent::Started { id: 1 });
    batch.accept(NativeEvent::Item {
        id: 1,
        outcome: NativeOutcome::Unsubscribed,
    });
    batch.accept(NativeEvent::Item {
        id: 2,
        outcome: NativeOutcome::NotSubscribed,
    });
    batch.accept(NativeEvent::Started { id: 3 });
    let outcomes = batch.finish(Some(steam_error("helper stopped"))).unwrap();

    assert_eq!(outcomes.len(), 4);
    assert_eq!(outcomes[&1], NativeOutcome::Unsubscribed);
    assert_eq!(outcomes[&2], NativeOutcome::NotSubscribed);
    assert!(matches!(outcomes[&3], NativeOutcome::Unconfirmed { .. }));
    assert!(matches!(outcomes[&4], NativeOutcome::Failed { .. }));
}

#[test]
fn exposes_session_initialization_failure_without_item_results() {
    let mut batch = Batch::new([1]);
    batch.accept(NativeEvent::Unavailable {
        detail: "Steam is offline".to_owned(),
    });
    let error = batch.finish(None).unwrap_err();

    assert_eq!(error.code, AppErrorCode::SteamUnavailable);
    assert_eq!(error.message, "Steam is offline");
}

#[test]
fn accepts_progress_after_an_unterminated_sdk_diagnostic() {
    let line = b"native SDK diagnostic \xff{\"type\":\"item\",\"id\":123,\"outcome\":{\"type\":\"unsubscribed\"}}\r\n";
    assert_eq!(
        parse_event(line),
        Some(NativeEvent::Item {
            id: 123,
            outcome: NativeOutcome::Unsubscribed
        })
    );
    assert_eq!(parse_event(b"native SDK diagnostic\n"), None);
}

#[test]
fn ignores_unknown_ids_and_keeps_a_completed_result() {
    let mut batch = Batch::new([1]);
    assert!(!batch.accept(NativeEvent::Started { id: 2 }));
    assert!(batch.accept(NativeEvent::Item {
        id: 1,
        outcome: NativeOutcome::NotSubscribed
    }));
    assert!(!batch.accept(NativeEvent::Started { id: 1 }));
    let outcomes = batch.finish(None).unwrap();

    assert_eq!(outcomes, HashMap::from([(1, NativeOutcome::NotSubscribed)]));
}
