//! Google Gemini — Vision + JSON schema (structured output)
//!
//! Configuration: set `GEMINI_API_KEY` (required) — loaded from `.env` in `lib::run`.
//! Optional: `GEMINI_MODEL` (default `gemini-2.5-flash-lite`).
//!
//! Uses `log` + `env_logger` instead of `println!` because GUI processes often have no console — run `RUST_LOG=info npx tauri dev`.

use std::env;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Deserialize;
use serde_json::{json, Value};

use super::types::{TitleDescription, VisionFrameAnalyzer};

const DEFAULT_MODEL: &str = "gemini-2.5-flash-lite";
const GEMINI_GENERATE_URL: &str =
    "https://generativelanguage.googleapis.com/v1beta/models";

pub struct GeminiAnalyzer {
    api_key: String,
    model: String,
}

impl GeminiAnalyzer {
    pub fn from_env() -> Result<Self, String> {
        let api_key = env::var("GEMINI_API_KEY").map_err(|_| {
            "Set GEMINI_API_KEY (e.g. in `.env` at the project root — see `.env.example`)".to_string()
        })?;
        if api_key.trim().is_empty() {
            return Err("GEMINI_API_KEY is empty".into());
        }
        let model = env::var("GEMINI_MODEL").unwrap_or_else(|_| DEFAULT_MODEL.to_string());

        Ok(Self { api_key, model })
    }
}

impl VisionFrameAnalyzer for GeminiAnalyzer {
    fn analyze_png(&self, png_bytes: &[u8]) -> Result<TitleDescription, String> {
        let b64 = B64.encode(png_bytes);
        log::debug!(
            "Gemini: sending image inline_data, base64 length ~{} chars",
            b64.len()
        );

        let body = json!({
            "contents": [{
                "role": "user",
                "parts": [
                    {
                        "text": "You are analyzing a desktop screenshot. Summarize what is visible. \
Return JSON only, matching the schema: a short title (about one line) and a richer description. \
Prefer the dominant language of any readable UI text (Thai or English). \
If the image is blank or unreadable, say so in the description."
                    },
                    {
                        "inline_data": {
                            "mime_type": "image/png",
                            "data": b64
                        }
                    }
                ]
            }],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
                "responseSchema": {
                    "type": "object",
                    "properties": {
                        "title": { "type": "string", "description": "Short headline for the screenshot" },
                        "description": { "type": "string", "description": "Longer summary of visible content" }
                    },
                    "required": ["title", "description"],
                    "propertyOrdering": ["title", "description"]
                }
            }
        });

        let url = format!(
            "{}/{model}:generateContent",
            GEMINI_GENERATE_URL,
            model = self.model
        );

        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(120))
            .build()
            .map_err(|e| e.to_string())?;

        let res = client
            .post(&url)
            .header("x-goog-api-key", &self.api_key)
            .json(&body)
            .send()
            .map_err(|e| format!("Gemini request failed: {e}"))?;

        let status = res.status();
        let text = res
            .text()
            .map_err(|e| format!("failed to read response body: {e}"))?;

        if !status.is_success() {
            let msg = parse_gemini_error(&text).unwrap_or_else(|| text.clone());
            log::error!(
                "Gemini HTTP {} — {}",
                status.as_u16(),
                truncate_for_log(&msg, 2000)
            );
            return Err(format!("Gemini HTTP {}: {}", status.as_u16(), msg));
        }

        parse_generate_content_to_title_description(&text)
    }
}

fn truncate_for_log(s: &str, max: usize) -> String {
    if s.len() <= max {
        s.to_string()
    } else {
        format!("{}… (truncated, total {} chars)", &s[..max], s.len())
    }
}

fn parse_generate_content_to_title_description(text: &str) -> Result<TitleDescription, String> {
    let root: Value = serde_json::from_str(text).map_err(|e| {
        format!(
            "failed to parse JSON response: {e} | raw: {}",
            truncate_for_log(text, 600)
        )
    })?;

    if let Some(err) = root.get("error") {
        return Err(format!("Gemini API error: {err}"));
    }

    let candidates = root
        .get("candidates")
        .and_then(|c| c.as_array())
        .ok_or_else(|| {
            let fb = root
                .get("promptFeedback")
                .map(|p| format!(" promptFeedback={p}"))
                .unwrap_or_default();
            format!(
                "response has no `candidates` field{fb} | sample: {}",
                truncate_for_log(text, 800)
            )
        })?;

    if candidates.is_empty() {
        let fb = root
            .get("promptFeedback")
            .map(|p| format!(" promptFeedback={p}"))
            .unwrap_or_default();
        return Err(format!(
            "candidates is empty (blocked or no content){fb} | sample: {}",
            truncate_for_log(text, 800)
        ));
    }

    let candidate0 = &candidates[0];
    if let Some(fr) = candidate0.get("finishReason").and_then(|x| x.as_str()) {
        log::debug!("Gemini finishReason={}", fr);
        if fr == "SAFETY" || fr == "BLOCKLIST" {
            return Err(format!(
                "model returned no content (finishReason={fr}) — try another image or model"
            ));
        }
    }

    let raw_json = candidate0
        .get("content")
        .and_then(|c| c.get("parts"))
        .and_then(|p| p.as_array())
        .and_then(|a| a.first())
        .and_then(|part| part.get("text"))
        .and_then(|t| t.as_str())
        .ok_or_else(|| {
            format!(
                "missing content.parts[].text | candidate[0]: {}",
                truncate_for_log(
                    &serde_json::to_string(candidate0).unwrap_or_else(|_| "{}".into()),
                    1200
                )
            )
        })?;

    let cleaned = strip_json_code_fence(raw_json);
    let td: TitleDescription = serde_json::from_str(cleaned.trim()).map_err(|e| {
        format!(
            "structured JSON does not match schema: {e} | content: {}",
            truncate_for_log(cleaned.trim(), 800)
        )
    })?;
    td.validate()?;
    Ok(td)
}

/// Some models wrap JSON in ```json … ``` fences.
fn strip_json_code_fence(s: &str) -> String {
    let t = s.trim();
    let Some(after_fence) = t.strip_prefix("```") else {
        return t.to_string();
    };
    let after_fence = after_fence.trim_start();
    let body = after_fence
        .strip_prefix("json")
        .or_else(|| after_fence.strip_prefix("JSON"))
        .unwrap_or(after_fence)
        .trim_start();
    if let Some(end) = body.rfind("```") {
        body[..end].trim().to_string()
    } else {
        body.to_string()
    }
}

fn parse_gemini_error(body: &str) -> Option<String> {
    #[derive(Deserialize)]
    struct ErrWrap {
        error: Option<GemErr>,
    }
    #[derive(Deserialize)]
    struct GemErr {
        message: Option<String>,
    }
    serde_json::from_str::<ErrWrap>(body)
        .ok()
        .and_then(|w| w.error)
        .and_then(|e| e.message)
}
