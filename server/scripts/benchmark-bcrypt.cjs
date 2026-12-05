#!/usr/bin/env node
"use strict";

// Diagnostic-only benchmark. This script does not modify authentication code,
// user records, password hashes, or production data.
const { performance } = require("node:perf_hooks");
const crypto = require("node:crypto");

const bcryptjs = require("bcryptjs");

const SAMPLE_COUNT = Number(process.env.BCRYPT_BENCH_SAMPLES || 8);
const WARMUP_COUNT = Number(process.env.BCRYPT_BENCH_WARMUPS || 2);
const ROUNDS = Number(process.env.BCRYPT_BENCH_ROUNDS || 12);

function percentile(values, percentileValue) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((percentileValue / 100) * sorted.length) - 1
  );
  return sorted[index];
}

function summarize(name, values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    implementation: name,
    samples: values.length,
    medianMs: Number(percentile(values, 50).toFixed(2)),
    p95Ms: Number(percentile(values, 95).toFixed(2)),
    meanMs: Number((total / values.length).toFixed(2)),
    minMs: Number(Math.min(...values).toFixed(2)),
    maxMs: Number(Math.max(...values).toFixed(2)),
  };
}

async function measure(name, compare, password, hash) {
  for (let i = 0; i < WARMUP_COUNT; i += 1) {
    const valid = await compare(password, hash);
    if (!valid) throw new Error(`${name} failed warmup verification`);
  }

  const durations = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 1) {
    const started = performance.now();
    const valid = await compare(password, hash);
    durations.push(performance.now() - started);
    if (!valid) throw new Error(`${name} failed verification`);
  }
  return summarize(name, durations);
}

async function main() {
  if (!Number.isInteger(SAMPLE_COUNT) || SAMPLE_COUNT < 3 || SAMPLE_COUNT > 50) {
    throw new Error("BCRYPT_BENCH_SAMPLES must be an integer from 3 to 50");
  }
  if (!Number.isInteger(WARMUP_COUNT) || WARMUP_COUNT < 0 || WARMUP_COUNT > 10) {
    throw new Error("BCRYPT_BENCH_WARMUPS must be an integer from 0 to 10");
  }
  if (!Number.isInteger(ROUNDS) || ROUNDS < 10 || ROUNDS > 14) {
    throw new Error("BCRYPT_BENCH_ROUNDS must be an integer from 10 to 14");
  }

  let nativeBcrypt;
  try {
    nativeBcrypt = require("bcrypt");
  } catch {
    nativeBcrypt = null;
  }

  // Use a disposable benchmark-only password/hash; never read real user data.
  const password = crypto.randomBytes(24).toString("base64url");
  const hash = await bcryptjs.hash(password, ROUNDS);

  const results = [];
  results.push(await measure("bcryptjs", bcryptjs.compare, password, hash));

  if (nativeBcrypt) {
    results.push(await measure("bcrypt", nativeBcrypt.compare, password, hash));
  }

  console.log(JSON.stringify({
    benchmark: "bcrypt-compare",
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    rounds: ROUNDS,
    warmups: WARMUP_COUNT,
    samples: SAMPLE_COUNT,
    nativeBcryptAvailable: Boolean(nativeBcrypt),
    results,
    note: "Sequential single-process measurements; compare results only across equivalent runs. No authentication implementation or production user data was changed."
  }, null, 2));

  if (!nativeBcrypt) {
    console.error("Native bcrypt not installed. Install it in this environment with: npm install --no-save bcrypt");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
