//! Stable result shapes — swap model/backend without changing the capture layer.

use serde::{Deserialize, Serialize};

/// Structured output from a vision LLM (extend fields here + per-backend schema).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TitleDescription {
    pub title: String,
    pub description: String,
}

impl TitleDescription {
    pub fn validate(&self) -> Result<(), String> {
        if self.title.trim().is_empty() {
            return Err("title is empty".into());
        }
        if self.description.trim().is_empty() {
            return Err("description is empty".into());
        }
        Ok(())
    }
}

/// Contract for an "image frame analyzer" — add new impls to switch to OpenAI or other models.
pub trait VisionFrameAnalyzer: Send + Sync {
    /// Raw PNG bytes (not base64).
    fn analyze_png(&self, png_bytes: &[u8]) -> Result<TitleDescription, String>;
}
