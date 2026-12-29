const SCRIPT_TAG_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const EVENT_HANDLER_RE = /\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_PROTO_RE = /javascript\s*:/gi;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const sanitizeString = (value) =>
  value
    .replace(SCRIPT_TAG_RE, '')
    .replace(EVENT_HANDLER_RE, '')
    .replace(JS_PROTO_RE, '')
    .trim();

export const sanitizeValue = (value, depth = 0) => {
  if (depth > 10 || value == null) return value;
  if (typeof value === 'string') return sanitizeString(value);
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (UNSAFE_KEYS.has(key)) continue;
      out[key] = sanitizeValue(val, depth + 1);
    }
    return out;
  }
  return value;
};

export const sanitizeInput = (req, _res, next) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params);
  }
  return next();
};

export default sanitizeInput;
