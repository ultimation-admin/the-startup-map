/**
 * Cloudflare R2 Orphan Garbage Collection Script
 * 
 * Compares objects in R2 against all active media references in Cloudflare D1.
 * Deletes unreferenced orphan objects older than 24 hours to prevent storage leak.
 */

const fs = require('fs');
const path = require('path');
const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = require('@aws-sdk/client-s3');

const envPath = path.resolve(process.cwd(), '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach(line => {
  const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
  if (match) {
    let value = match[2] || '';
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    env[match[1]] = value;
  }
});

const accountId = env.CLOUDFLARE_ACCOUNT_ID;
const databaseId = env.CLOUDFLARE_D1_DATABASE_ID;
const apiToken = env.CLOUDFLARE_D1_API_TOKEN || env.CLOUDFLARE_API_TOKEN;
const bucketName = env.R2_BUCKET_NAME || "the-startup-map-media";
const accessKeyId = env.R2_ACCESS_KEY_ID || env.CLOUDFLARE_R2_ACCESS_KEY_ID;
const secretAccessKey = env.R2_SECRET_ACCESS_KEY || env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

const s3 = new S3Client({
  region: 'auto',
  endpoint,
  credentials: {
    accessKeyId,
    secretAccessKey,
  },
});

async function executeD1(sql, params = []) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params })
  });
  const data = await res.json();
  if (!data.success) {
    throw new Error(`D1 query failed: ${JSON.stringify(data.errors)}`);
  }
  return data.result && data.result[0] ? data.result[0].results : [];
}

function extractKey(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null;

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const u = new URL(trimmed);
      return u.pathname.replace(/^\/+/, '');
    }
  } catch (e) {}

  if (trimmed.startsWith('/api/media')) {
    try {
      const u = new URL(trimmed, 'https://dummy.invalid');
      const k = u.searchParams.get('key');
      if (k) return k.replace(/^\/+/, '');
      return u.pathname.replace(/^\/api\/media\/?/, '').replace(/^\/+/, '');
    } catch (e) {}
  }

  return trimmed.replace(/^\/+/, '');
}

async function run() {
  console.log("=== R2 ORPHAN GARBAGE COLLECTION ===");
  console.log(`Connecting to R2 Bucket: ${bucketName}...`);

  let r2Objects = [];
  let continuationToken = undefined;
  do {
    const listRes = await s3.send(new ListObjectsV2Command({
      Bucket: bucketName,
      ContinuationToken: continuationToken,
    }));
    if (listRes.Contents) {
      r2Objects.push(...listRes.Contents);
    }
    continuationToken = listRes.NextContinuationToken;
  } while (continuationToken);

  console.log(`Found ${r2Objects.length} total objects in R2.`);

  // Collect all referenced keys in D1
  console.log("Querying all active media references in Cloudflare D1...");
  const queries = [
    "SELECT logo_url as url FROM listings WHERE logo_url IS NOT NULL",
    "SELECT image_url as url FROM community_posts WHERE image_url IS NOT NULL",
    "SELECT user_avatar as url FROM community_posts WHERE user_avatar IS NOT NULL",
    "SELECT media_url as url FROM spotlights WHERE media_url IS NOT NULL",
    "SELECT logo_url as url FROM spotlights WHERE logo_url IS NOT NULL",
    "SELECT content as url FROM site_settings WHERE key IN ('logo_url', 'favicon_url')",
    "SELECT avatar_url as url FROM profiles WHERE avatar_url IS NOT NULL",
  ];

  const referencedKeys = new Set();
  for (const q of queries) {
    try {
      const rows = await executeD1(q);
      for (const r of rows) {
        const k = extractKey(r.url);
        if (k) referencedKeys.add(k);
      }
    } catch (e) {
      // Table might not exist or empty
    }
  }

  console.log(`Found ${referencedKeys.size} distinct referenced media keys in D1:`);
  for (const k of referencedKeys) {
    console.log(`  + ${k}`);
  }

  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const orphanKeys = [];

  for (const obj of r2Objects) {
    const key = obj.Key;
    const ageMs = now - new Date(obj.LastModified).getTime();

    if (!referencedKeys.has(key)) {
      // Only delete orphans older than 24 hours to prevent race condition with in-flight uploads
      if (ageMs > ONE_DAY_MS) {
        orphanKeys.push(key);
        console.log(`  - [ORPHAN >24h] ${key} (${(obj.Size / 1024).toFixed(1)} KB, modified: ${obj.LastModified})`);
      } else {
        console.log(`  ~ [UNREFERENCED RECENT <24h, keeping] ${key}`);
      }
    }
  }

  console.log(`\nIdentified ${orphanKeys.length} orphan objects older than 24h eligible for deletion.`);

  if (orphanKeys.length > 0) {
    // Delete in batches of 1000
    for (let i = 0; i < orphanKeys.length; i += 1000) {
      const batch = orphanKeys.slice(i, i + 1000).map(Key => ({ Key }));
      await s3.send(new DeleteObjectsCommand({
        Bucket: bucketName,
        Delete: { Objects: batch }
      }));
    }
    console.log(`Successfully purged ${orphanKeys.length} orphan objects from R2 bucket!`);
  } else {
    console.log("No orphan objects to purge.");
  }

  console.log("=== R2 CLEANUP COMPLETE ===");
}

run().catch(err => {
  console.error("Cleanup error:", err);
  process.exit(1);
});
