/** Shared limits for saved signal rules and the cron job that sends them to the AI API. */
export const MAX_SIGNAL_RULES = 30
export const MAX_SIGNAL_RULE_CHARS = 1000
/** 30 Japanese rules of 1000 chars can exceed 100KB in UTF-8 JSON. */
export const MAX_SIGNAL_RULES_BODY_BYTES = 256 * 1024
/** Numbered join of every accepted rule, plus separators. */
export const MAX_SIGNAL_RULES_TEXT_CHARS =
  MAX_SIGNAL_RULES * (MAX_SIGNAL_RULE_CHARS + 8)
/** Safety cap for legacy Redis values written before the settings limits. */
export const MAX_SIGNAL_EVAL_TEXT_CHARS = 64 * 1024
