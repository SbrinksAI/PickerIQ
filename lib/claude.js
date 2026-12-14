import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ timeout: 50_000, maxRetries: 1 });

export const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    artist_author: { type: 'string' },
    value_tier: { type: 'string', enum: ['high', 'medium', 'low'] },
    reason: { type: 'string' },
    what_to_check: { type: 'array', items: { type: 'string' } },
    ebay_search_query: { type: 'string' },
    location_description: { type: 'string' },
    is_key_issue: { type: 'boolean' }
  },
  required: ['title', 'artist_author', 'value_tier', 'reason', 'what_to_check', 'ebay_search_query', 'location_description', 'is_key_issue'],
  additionalProperties: false
};

export const SCAN_SCHEMA = {
  type: 'object',
  properties: {
    total_items_spotted: { type: 'integer' },
    items: { type: 'array', items: ITEM_SCHEMA }
  },
  required: ['total_items_spotted', 'items'],
  additionalProperties: false
};

export class ScanError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Thinking is off (between_tools) because Sonnet 5.5 thinks by default, which adds seconds to every scan.
export async function askClaude({ system, content, schema }) {
  const msg = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'between_tools' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }]
  });

  if (msg.stop_reason === 'refusal') {
    throw new ScanError(422, 'The AI could not analyze this photo. Try a different shot.');
  }
  if (msg.stop_reason === 'max_tokens') {
    throw new ScanError(500, 'Too many items in one photo. Try a closer shot.');
  }
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(text);
}

export function sendError(res, err) {
  if (err instanceof ScanError) return res.status(err.status).json({ error: err.message });
  if (err instanceof Anthropic.RateLimitError || (err instanceof Anthropic.APIError && err.status === 529)) {
    return res.status(503).json({ error: 'overloaded' });
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return res.status(504).json({ error: 'The scan took too long. Try again.' });
  }
  if (err instanceof Anthropic.APIError) {
    return res.status(500).json({ error: `Claude API error ${err.status}: ${err.message}`.slice(0, 300) });
  }
  return res.status(500).json({ error: err.message });
}

export function soldSearchUrl(query, catId) {
  return `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(query)}&_sacat=${catId}&LH_Complete=1&LH_Sold=1`;
}
