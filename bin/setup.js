#!/usr/bin/env node
/**
 * Setup script — generates a self-signed SSL certificate for local development.
 * Run: npm run setup  (after npm install)
 *
 * The generated server.key and server.cert are gitignored.
 * Re-run this script anytime you need a fresh cert.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const KEY_PATH = path.join(__dirname, '..', 'server.key');
const CERT_PATH = path.join(__dirname, '..', 'server.cert');

// Check if openssl is available
try {
  execSync('openssl version', { stdio: 'ignore' });
} catch {
  console.error('❌ openssl not found. Install it before running setup.');
  console.error('   macOS: brew install openssl');
  console.error('   Windows: choco install openssl or use OpenSSL for Windows');
  process.exit(1);
}

// Check if certs already exist
if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
  console.log('ℹ️  Certificates already exist at:');
  console.log(`   ${KEY_PATH}`);
  console.log(`   ${CERT_PATH}`);
  const overwrite = process.argv.includes('--force') || process.argv.includes('-f');
  if (!overwrite) {
    console.log('   Re-run with --force to regenerate.');
    console.log('✅ Setup complete.');
    process.exit(0);
  }
  console.log('🔄 Regenerating certificates (--force)...');
}

try {
  execSync(
    'openssl req -nodes -new -x509 ' +
    '-keyout server.key ' +
    '-out server.cert ' +
    '-subj "/C=US/ST=Local/L=Local/O=LocalCam/OU=Dev/CN=localhost"',
    {
      cwd: path.join(__dirname, '..'),
      stdio: 'inherit',
    }
  );
  console.log('✅ SSL certificate generated successfully.');
  console.log('   Key:  server.key');
  console.log('   Cert: server.cert');
  console.log('');
  console.log('📱 On your phone, connect to the laptop hotspot and visit:');
  console.log('   https://<laptop-hotspot-ip>:3000/client');
  console.log('   (Accept the self-signed cert warning in the browser.)');
} catch (err) {
  console.error('❌ Failed to generate certificate.');
  console.error(err.message);
  process.exit(1);
}
