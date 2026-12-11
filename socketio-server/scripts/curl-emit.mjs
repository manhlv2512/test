#!/usr/bin/env node
/**
 * Sinh curl command có HMAC signature để gọi POST /api/messages/emit.
 *
 * Dùng:
 *   node scripts/curl-emit.mjs <clientIds> <data-json>
 *
 * Ví dụ:
 *   node scripts/curl-emit.mjs client-123,client-456 '{"title":"Hello"}'
 */

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// --- Load .env ---
const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

// --- Args ---
const [clientIdsArg, dataArg] = process.argv.slice(2);
if (!clientIdsArg || !dataArg) {
  console.error("Dùng: node scripts/curl-emit.mjs <clientId1,clientId2> '<data-json>'");
  process.exit(1);
}
const clientIds = clientIdsArg.split(',').map((s) => s.trim()).filter(Boolean);
let data;
try {
  data = JSON.parse(dataArg);
} catch {
  console.error('data-json không hợp lệ');
  process.exit(1);
}

// --- Config ---
const API_HOST = process.env.API_HOST || `http://localhost:${process.env.PORT || 3001}`;
const KEY_PAIRS = JSON.parse(process.env.AUTH_KEY_PAIRS);
const apiKey = KEY_PAIRS.find((k) => k.permissions.includes('message:emit'));
if (!apiKey) {
  console.error('Không tìm thấy key có quyền message:emit trong AUTH_KEY_PAIRS');
  process.exit(1);
}

// --- Build request ---
const METHOD = 'POST';
const REQUEST_PATH = '/api/messages/emit';
const body = JSON.stringify({ data, clientIds });
const timestamp = String(Date.now());
const nonce = randomBytes(16).toString('hex');
const bodyHash = createHash('sha256').update(body).digest('hex');
const canonicalPayload = JSON.stringify([
  'http.request',
  apiKey.keyId,
  METHOD,
  REQUEST_PATH,
  timestamp,
  nonce,
  bodyHash,
]);
const signature = createHmac('sha256', apiKey.secret).update(canonicalPayload).digest('hex');

// --- Print curl ---
console.log(`curl -s -X ${METHOD} \\`);
console.log(`  '${API_HOST}${REQUEST_PATH}' \\`);
console.log(`  -H 'Content-Type: application/json' \\`);
console.log(`  -H 'x-api-key: ${apiKey.keyId}' \\`);
console.log(`  -H 'x-timestamp: ${timestamp}' \\`);
console.log(`  -H 'x-nonce: ${nonce}' \\`);
console.log(`  -H 'x-signature: ${signature}' \\`);
console.log(`  -d '${body}'`);
