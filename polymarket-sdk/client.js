const { config } = require('./config');

/**
 * client.js — thin fetch wrapper for Polymarket public APIs
 */

async function request(base, pathname, { query, method = 'GET', body, headers } = {}) {
  const url = new URL(pathname.replace(/^\//, ''), base.endsWith('/') ? base : `${base}/`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }

  const res = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    throw new Error(`Polymarket ${method} ${url.pathname} → ${res.status}: ${detail}`);
  }

  return data;
}

function gamma(pathname, options) {
  return request(config.gammaBase, pathname, options);
}

function clob(pathname, options) {
  return request(config.clobBase, pathname, options);
}

module.exports = { request, gamma, clob };
