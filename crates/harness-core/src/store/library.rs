//! Local message library. A bookmark is a reference to one immutable event.
//! Neither search nor bookmarks create a second copy of the conversation.
use super::Store;
use anyhow::{bail, Context, Result};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use std::path::Path;

const PAGE_SIZE: usize = 24;
const SCAN_ROWS: usize = 500;
const SCAN_BYTES: usize = 4 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Search {
    query: String,
    role: Option<String>,
    project: Option<ProjectScope>,
    before_seq: Option<i64>,
    #[serde(default)]
    bookmarks_only: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectScope {
    workspace: String,
    device_id: String,
}

#[derive(Deserialize)]
struct DisplayMessage {
    role: String,
    content: Option<Value>,
}

impl DisplayMessage {
    // Mirror extractUserMessageView. Do not index tool JSON, reasoning, file
    // references generated for images, or injected summaries.
    fn text(self) -> Option<String> {
        if !matches!(self.role.as_str(), "user" | "assistant") {
            return None;
        }
        let text = match self.content? {
            Value::String(text) => text,
            Value::Array(parts) => parts
                .iter()
                .filter(|p| p["type"] == "text")
                .filter_map(|p| p["text"].as_str())
                .filter(|text| !text.starts_with("[Saved image artifact:"))
                .collect::<Vec<_>>()
                .join("\n"),
            _ => return None,
        };
        (!text.trim().is_empty()).then_some(text)
    }
}

/// Map a lowercase UTF-8 match back to the original bytes, including when
/// converting one character to lowercase expands it (e.g. U+0130).
pub(super) fn match_range(text: &str, needle: &str) -> Option<(usize, usize)> {
    if needle.is_empty() {
        return Some((0, 0));
    }
    let offset = text.to_lowercase().find(needle)?;
    if text.is_ascii() {
        return Some((offset, offset + needle.len()));
    }
    let mut folded = 0;
    let mut start = None;
    for (index, ch) in text.char_indices() {
        folded += ch.to_lowercase().map(char::len_utf8).sum::<usize>();
        if folded > offset && start.is_none() {
            start = Some(index);
        }
        if folded >= offset + needle.len() {
            return Some((start?, index + ch.len_utf8()));
        }
    }
    None
}

fn excerpt(text: &str, needle: &str) -> Option<Value> {
    let (start, end) = match_range(text, needle)?;
    let left = text[..start]
        .char_indices()
        .rev()
        .nth(51)
        .map_or(0, |(i, _)| i);
    let right = text[end..]
        .char_indices()
        .nth(if needle.is_empty() { 144 } else { 92 })
        .map_or(text.len(), |(i, _)| end + i);
    Some(json!({
        "prefix": format!("{}{}", if left > 0 { "…" } else { "" }, &text[left..start]),
        "matched": &text[start..end],
        "suffix": format!("{}{}", &text[end..right], if right < text.len() { "…" } else { "" }),
    }))
}

pub(crate) fn search(path: &Path, search: Search) -> Result<Value> {
    let query = search.query.trim();
    if (query.is_empty() && !search.bookmarks_only) || query.chars().count() > 200 {
        bail!("请输入 1 到 200 个字符的搜索内容")
    }
    if search
        .role
        .as_deref()
        .is_some_and(|role| !matches!(role, "user" | "assistant"))
    {
        bail!("只能检索用户或模型的消息")
    }
    if search.before_seq.is_some_and(|seq| seq <= 0) {
        bail!("无效的消息游标")
    }
    let needle = query.to_lowercase();
    let (workspace, device) = match &search.project {
        Some(scope) => (Some(&scope.workspace), Some(&scope.device_id)),
        None => (None, None),
    };
    // A separate read-only WAL snapshot keeps scans off the agent's writer mutex.
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let source = if search.bookmarks_only {
        "message_bookmarks b JOIN events e ON e.seq=b.event_seq"
    } else {
        "events e LEFT JOIN message_bookmarks b ON b.event_seq=e.seq"
    };
    let cursor = if search.bookmarks_only {
        "b.event_seq"
    } else {
        "e.seq"
    };
    let mut stmt = db.prepare(&format!(
        "SELECT e.seq,e.session_id,e.created_at,b.event_seq IS NOT NULL,e.payload
         FROM {source} JOIN sessions s ON s.id=e.session_id
         WHERE e.kind='message' AND {cursor} < ?1
         AND (?2 IS NULL OR (s.workspace=?2 AND s.device_id=?3))
         ORDER BY {cursor} DESC LIMIT ?4"
    ))?;
    let mut rows = stmt.query(params![
        search.before_seq.unwrap_or(i64::MAX),
        workspace,
        device,
        SCAN_ROWS + 1
    ])?;
    let mut items = Vec::new();
    let mut last = None;
    let mut next = None;
    let mut scanned = 0;
    let mut bytes = 0;
    while let Some(row) = rows.next()? {
        if items.len() >= PAGE_SIZE || scanned >= SCAN_ROWS || bytes >= SCAN_BYTES {
            next = last;
            break;
        }
        let seq = row.get::<_, i64>(0)?;
        last = Some(seq);
        scanned += 1;
        let raw = row.get_ref(4)?.as_str()?;
        bytes += raw.len();
        let message: DisplayMessage = serde_json::from_str(raw)?;
        if search
            .role
            .as_ref()
            .is_some_and(|role| role != &message.role)
        {
            continue;
        }
        let role = message.role.clone();
        let Some(text) = message.text() else { continue };
        if let Some(snippet) = excerpt(&text, &needle) {
            items.push(json!({"seq":seq,"sessionId":row.get::<_,String>(1)?,
                "createdAt":row.get::<_,String>(2)?,"bookmarked":row.get::<_,bool>(3)?,
                "role":role,"snippet":snippet}));
        }
    }
    Ok(json!({"items":items,"nextBeforeSeq":next,"scanned":scanned}))
}

fn display_text(db: &Connection, session: &str, seq: i64) -> Result<String> {
    let raw: String = db
        .query_row(
            "SELECT payload FROM events WHERE seq=?1 AND session_id=?2 AND kind='message'",
            params![seq, session],
            |row| row.get(0),
        )
        .optional()?
        .context("消息不存在或已删除")?;

    serde_json::from_str::<DisplayMessage>(&raw)?
        .text()
        .context("只能引用或收藏用户或模型的正文消息")
}

impl Store {
    pub(crate) fn message_quote(&self, session: &str, seq: i64) -> Result<Value> {
        // Resolve the exact event again. Search hits can outlive a deleted conversation.
        let mut text = display_text(&self.db.lock().unwrap(), session, seq)?;
        let boundary = text.char_indices().nth(8000);
        if let Some((index, _)) = boundary {
            text.truncate(index);
        }
        Ok(json!({"text":text,"truncated":boundary.is_some()}))
    }

    pub(crate) fn set_bookmark(&self, session: &str, seq: i64, bookmarked: bool) -> Result<()> {
        let db = self.db.lock().unwrap();
        display_text(&db, session, seq)?;
        if bookmarked {
            db.execute(
                "INSERT OR IGNORE INTO message_bookmarks(event_seq) VALUES(?1)",
                [seq],
            )?;
        } else {
            db.execute("DELETE FROM message_bookmarks WHERE event_seq=?1", [seq])?;
        }
        Ok(())
    }
}
