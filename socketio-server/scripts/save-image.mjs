#!/usr/bin/env node
/**
 * Pull image Node từ Docker Hub (máy có internet) và đóng gói thành file .tar
 * để copy sang server offline rồi dùng "docker load".
 *
 * Dùng:
 *   node scripts/save-image.mjs [image]
 *
 * Ví dụ:
 *   node scripts/save-image.mjs
 *   node scripts/save-image.mjs node:20-alpine
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .env để đọc NODE_IMAGE nếu có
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

const image = process.argv[2] || process.env.NODE_IMAGE || 'node:20-alpine';
const platform = process.argv[3] || process.env.IMAGE_PLATFORM || 'linux/amd64';
const safeImageName = image.replace(/[/:]/g, '-');
const releaseDir = resolve(process.cwd(), 'release');
const outputFile = resolve(releaseDir, `${safeImageName}-amd64.tar`);

mkdirSync(releaseDir, { recursive: true });

console.log(`Image    : ${image}`);
console.log(`Platform : ${platform}`);
console.log(`Output   : ${outputFile}\n`);

// 1. Pull image đúng platform
console.log('>>> docker pull...');
const pull = spawnSync(
  'docker', ['pull', '--platform', platform, image],
  { stdio: 'inherit' },
);
if (pull.status !== 0) {
  console.error('docker pull thất bại');
  process.exit(pull.status || 1);
}

// 2. Save image thành file .tar
console.log(`\n>>> docker save → ${outputFile} ...`);
const save = spawnSync('docker', ['save', '-o', outputFile, image], { stdio: 'inherit' });
if (save.status !== 0) {
  console.error('docker save thất bại');
  process.exit(save.status || 1);
}

console.log(`\nHoàn tất: ${outputFile}`);
console.log('\nCopy sang server offline rồi chạy:');
console.log(`  docker load -i ${safeImageName}-amd64.tar`);
console.log(`  docker image inspect ${image}`);
