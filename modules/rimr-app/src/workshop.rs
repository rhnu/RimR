use std::{collections::HashMap, path::Path, pin::pin, time::Duration};

use rimr_steam::{NativeEvent, NativeOutcome, NativeRequest};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStderr, ChildStdin, ChildStdout},
    time::{Instant, timeout, timeout_at},
};

use crate::{AppError, AppErrorCode, AppResult, workshop_runtime::spawn_helper};

// A catalog scan holds the workspace operation lock. Steam is optional for that scan.
const ORDER_TIMEOUT: Duration = Duration::from_secs(2);
const FIRST_RESPONSE: Duration = Duration::from_secs(5);
const RESPONSE_IDLE: Duration = Duration::from_secs(60);
const EXIT_GRACE: Duration = Duration::from_secs(5);

pub(crate) async fn unsubscribe(
    game_dir: &Path,
    ids: Vec<u64>,
) -> AppResult<HashMap<u64, NativeOutcome>> {
    let mut batch = Batch::new(ids.iter().copied());
    let result = run_helper(game_dir, &NativeRequest::Unsubscribe { ids }, |event| {
        batch.accept(event)
    })
    .await;
    batch.finish(result.err())
}

/// Fetch the current account's ordered, locally enabled subscriptions.
pub(crate) async fn subscription_order(game_dir: &Path) -> AppResult<Vec<u64>> {
    let mut result = None;
    let query = run_helper(game_dir, &NativeRequest::SubscriptionOrder, |event| {
        result = Some(match event {
            NativeEvent::SubscriptionOrder { ids } => Ok(ids),
            NativeEvent::Unavailable { detail } => Err(steam_error(detail)),
            _ => return false,
        });
        true
    });
    // Bound startup, the read-only exchange and shutdown together. The helper
    // is killed on drop. A separate process handles each unsubscribe batch.
    timeout(ORDER_TIMEOUT, query).await.map_err(|error| {
        steam_error("Timed out querying Steam Workshop subscription order").with_source(error)
    })??;
    result.unwrap_or_else(|| Err(steam_error("Steam did not return a subscription order")))
}

async fn run_helper(
    game_dir: &Path,
    request: &NativeRequest,
    mut accept: impl FnMut(NativeEvent) -> bool,
) -> AppResult<()> {
    let mut request = serde_json::to_vec(request)?;
    request.push(b'\n');

    let mut helper = timeout(FIRST_RESPONSE, spawn_helper(game_dir))
        .await
        .map_err(|error| {
            steam_error("Steam Workshop helper startup timed out").with_source(error)
        })??;
    let child = &mut helper.child;

    let (Some(stdin), Some(stdout), Some(stderr)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        kill_and_wait(child).await;
        return Err(steam_error(
            "The Steam Workshop helper pipes are unavailable",
        ));
    };

    let failure = {
        let mut exchange = pin!(exchange(child, stdin, stdout, &request, &mut accept));
        let mut diagnostics = pin!(read_diagnostics(stderr));
        tokio::select! {
            failure = exchange.as_mut() => {
                if timeout(EXIT_GRACE, diagnostics).await.is_err() {
                    tracing::debug!("Steam Workshop helper stderr did not close");
                }
                failure
            }
            () = diagnostics.as_mut() => exchange.await,
        }
    };
    failure.map_or(Ok(()), Err)
}

async fn exchange(
    child: &mut Child,
    mut stdin: ChildStdin,
    stdout: ChildStdout,
    request: &[u8],
    accept: &mut impl FnMut(NativeEvent) -> bool,
) -> Option<AppError> {
    let mut reader = BufReader::new(stdout);
    let mut line = Vec::new();
    let result = async {
        let write_request = async {
            timeout(FIRST_RESPONSE, stdin.write_all(request))
                .await
                .map_err(|error| {
                    steam_error("The Steam Workshop helper did not read its request")
                        .with_source(error)
                })?
                .map_err(|error| {
                    steam_error("Could not send the request to the Steam Workshop helper")
                        .with_source(error)
                })?;
            drop(stdin);
            Ok(())
        };
        tokio::try_join!(write_request, read_events(&mut reader, &mut line, accept))?;
        let status = timeout(EXIT_GRACE, child.wait())
            .await
            .map_err(|error| {
                steam_error("The Steam Workshop helper did not exit").with_source(error)
            })?
            .map_err(|error| {
                steam_error("Could not wait for the Steam Workshop helper").with_source(error)
            })?;
        if !status.success() {
            return Err(steam_error(format!(
                "The Steam Workshop helper exited with {status}"
            )));
        }
        Ok(())
    }
    .await;
    let error = result.err()?;

    kill_and_wait(child).await;
    // The pipe may still contain results flushed before the helper stopped.
    match timeout(EXIT_GRACE, read_events(&mut reader, &mut line, accept)).await {
        Ok(Ok(())) => {},
        Ok(Err(error)) => tracing::debug!(error = %error.report(), "Could not drain helper stdout"),
        Err(error) => tracing::debug!(?error, "Timed out while draining helper stdout"),
    }
    Some(error)
}

async fn kill_and_wait(child: &mut Child) {
    if let Err(error) = child.start_kill() {
        tracing::warn!(?error, "Could not stop the Steam Workshop helper");
    }
    match timeout(EXIT_GRACE, child.wait()).await {
        Ok(Ok(_)) => {},
        Ok(Err(error)) => tracing::warn!(?error, "Could not reap the Steam Workshop helper"),
        Err(error) => tracing::warn!(?error, "Timed out reaping the Steam Workshop helper"),
    }
}

async fn read_events(
    reader: &mut BufReader<ChildStdout>,
    line: &mut Vec<u8>,
    accept: &mut impl FnMut(NativeEvent) -> bool,
) -> AppResult<()> {
    let mut deadline = Instant::now() + FIRST_RESPONSE;
    loop {
        let count = timeout_at(deadline, reader.read_until(b'\n', line))
            .await
            .map_err(|error| {
                steam_error("The Steam Workshop helper stopped reporting results")
                    .with_source(error)
            })?
            .map_err(|error| {
                steam_error("Could not read the Steam Workshop helper result").with_source(error)
            })?;
        let event = parse_event(line);
        line.clear();
        if let Some(event) = event {
            let terminal = matches!(
                event,
                NativeEvent::Unavailable { .. } | NativeEvent::SubscriptionOrder { .. }
            );
            if accept(event) {
                if terminal {
                    return Ok(());
                }
                deadline = Instant::now() + RESPONSE_IDLE;
            }
        }
        if count == 0 {
            return Ok(());
        }
    }
}

fn parse_event(line: &[u8]) -> Option<NativeEvent> {
    if let Ok(event) = serde_json::from_slice(line) {
        return Some(event);
    }
    // Steamworks can write a diagnostic without a newline before our JSON event.
    let marker = b"{\"type\":";
    if let Some((offset, event)) = line
        .windows(marker.len())
        .enumerate()
        .skip(1)
        .filter(|(_, part)| *part == marker)
        .find_map(|(offset, _)| {
            serde_json::from_slice(&line[offset..])
                .ok()
                .map(|event| (offset, event))
        })
    {
        log_helper_line("stdout", &line[..offset]);
        return Some(event);
    }
    log_helper_line("stdout", line);
    None
}

async fn read_diagnostics(stderr: ChildStderr) {
    let mut reader = BufReader::new(stderr);
    let mut line = Vec::new();
    loop {
        match reader.read_until(b'\n', &mut line).await {
            Ok(0) => return,
            Ok(_) => log_helper_line("stderr", &line),
            Err(error) => {
                tracing::debug!(?error, "Could not read Steam Workshop helper stderr");
                return;
            },
        }
        line.clear();
    }
}

fn log_helper_line(stream: &'static str, line: &[u8]) {
    let line = String::from_utf8_lossy(line);
    let detail = line.trim_end_matches(['\r', '\n']);
    if !detail.is_empty() {
        tracing::debug!(stream, %detail, "Steam Workshop helper diagnostic");
    }
}

fn steam_error(message: impl Into<String>) -> AppError {
    AppError::new(AppErrorCode::SteamUnavailable, message)
}

#[derive(Debug)]
enum ItemProgress {
    Pending,
    Started,
    Finished(NativeOutcome),
}

struct Batch {
    items: HashMap<u64, ItemProgress>,
    unavailable: Option<String>,
}

impl Batch {
    fn new(ids: impl IntoIterator<Item = u64>) -> Self {
        Self {
            items: ids
                .into_iter()
                .map(|id| (id, ItemProgress::Pending))
                .collect(),
            unavailable: None,
        }
    }

    /// Return whether this line adds information to the request.
    fn accept(&mut self, event: NativeEvent) -> bool {
        if self.unavailable.is_some() {
            tracing::debug!(
                ?event,
                "Ignored event after the Steam Workshop helper initialization failure"
            );
            return false;
        }
        let (id, progress) = match event {
            NativeEvent::SubscriptionOrder { .. } => return false,
            NativeEvent::Started { id } => (id, ItemProgress::Started),
            NativeEvent::Item { id, outcome } => (id, ItemProgress::Finished(outcome)),
            NativeEvent::Unavailable { detail } => {
                if self
                    .items
                    .values()
                    .all(|item| matches!(item, ItemProgress::Pending))
                {
                    self.unavailable = Some(detail);
                    return true;
                }
                tracing::debug!(%detail, "Ignored a Steam Workshop helper initialization failure after progress");
                return false;
            },
        };
        match (self.items.get_mut(&id), &progress) {
            (Some(item @ ItemProgress::Pending), _)
            | (Some(item @ ItemProgress::Started), ItemProgress::Finished(_)) => {
                *item = progress;
                true
            },
            _ => {
                tracing::debug!(
                    id,
                    ?progress,
                    "Ignored an unexpected Steam Workshop helper event"
                );
                false
            },
        }
    }

    fn finish(self, failure: Option<AppError>) -> AppResult<HashMap<u64, NativeOutcome>> {
        let incomplete = self
            .items
            .values()
            .any(|item| !matches!(item, ItemProgress::Finished(_)));
        let failure = self.unavailable.map(steam_error).or(failure).or_else(|| {
            incomplete.then(|| steam_error("The Steam Workshop helper did not report every result"))
        });
        let detail = match failure {
            Some(error) => {
                if self
                    .items
                    .values()
                    .all(|item| matches!(item, ItemProgress::Pending))
                {
                    return Err(error);
                }
                let detail = error.report();
                tracing::warn!(%detail, "Steam Workshop helper finished with an error");
                detail
            },
            None => String::new(),
        };
        Ok(self
            .items
            .into_iter()
            .map(|(id, item)| {
                let outcome = match item {
                    ItemProgress::Pending => NativeOutcome::Failed {
                        detail: format!("The item was not submitted to Steam. {detail}"),
                    },
                    ItemProgress::Started => NativeOutcome::Unconfirmed {
                        detail: detail.clone(),
                    },
                    ItemProgress::Finished(outcome) => outcome,
                };
                (id, outcome)
            })
            .collect())
    }
}

#[cfg(test)]
mod tests;
