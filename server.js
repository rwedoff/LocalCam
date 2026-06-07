#!/usr/bin/env node
/**
 * LocalCam — WebRTC Signaling Server
 *
 * Serves static HTML pages and routes WebRTC signaling (offers, answers,
 * ICE candidates) between a single host (laptop webcam) and a single
 * client (phone browser) over WSS.
 *
 * Usage:
 *   npm install
 *   npm run setup          # generate self-signed SSL cert
 *   npm start              # run the server
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const express = require('express');
const { Server: WSServer } = require('ws');
const { exec } = require('child_process');

// ── Load environment ────────────────────────────────────────────────
require('dotenv').config({ path: path.join(__dirname, '.env') });

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// ── HTTPS server with self-signed cert ──────────────────────────────
const keyPath = path.join(__dirname, 'server.key');
const certPath = path.join(__dirname, 'server.cert');

if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  console.error('❌ SSL certificates not found.');
  console.error('   Run: npm run setup');
  console.error('   Or generate manually: openssl req -nodes -new -x509 -keyout server.key -out server.cert');
  process.exit(1);
}

const app = express();

const httpsServer = https.createServer(
  {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  },
  app
);

// ── Express: static file serving ────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── Express: route handlers ─────────────────────────────────────────
app.get('/host', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

app.get('/client', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'client.html'));
});

// ── API: Get mobile hotspot IP ──────────────────────────────────────
app.get('/api/hotspot-ip', (req, res) => {
  exec('ipconfig', (error, stdout, stderr) => {
    if (error) {
      return res.status(500).json({ error: 'Could not get IP config' });
    }

    // Look for "Local Area Connection*" adapters (typically mobile hotspot)
    const lines = stdout.split('\n');
    let hotspotIp = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Mobile hotspot adapters usually have "Local Area Connection*" in the name
      if (line.includes('Local Area Connection*') && !line.includes('Media disconnected')) {
        // Look for the IPv4 address in the next few lines
        for (let j = i; j < Math.min(i + 10, lines.length); j++) {
          const ipMatch = lines[j].match(/IPv4 Address[.\s:]+(\d+\.\d+\.\d+\.\d+)/i);
          if (ipMatch) {
            hotspotIp = ipMatch[1];
            break;
          }
        }
        if (hotspotIp) break;
      }
    }

    // Fallback to the hardcoded hotspot IP if not found
    hotspotIp = hotspotIp || '192.168.137.1';
    res.json({ ip: hotspotIp });
  });
});

// ── WebSocket signaling server ──────────────────────────────────────
const wss = new WSServer({ server: httpsServer });
let hostSocket = null;
let clientSocket = null;

// Heartbeat: ping clients every 60s to detect stale connections
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      const role = ws === hostSocket ? 'host' : 'client';
      console.log(`⚠️  ${role} connection timed out — closing`);
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    ws.ping();
  });
}, 60000);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      console.error('❌ Invalid JSON from client');
      return;
    }

    // ── Role registration ───────────────────────────────────────
    if (data.type === 'register-host') {
      if (hostSocket && hostSocket !== ws) {
        // Kick old host
        hostSocket.send(JSON.stringify({ type: 'error', message: 'Another host connected. This connection is closed.' }));
        hostSocket.close();
      }
      hostSocket = ws;
      console.log('🎥 Host connected');
      // Notify existing client that a new host is ready
      if (clientSocket && clientSocket.readyState === 1) {
        clientSocket.send(JSON.stringify({ type: 'host-ready' }));
      }
      return;
    }

    if (data.type === 'register-client') {
      if (clientSocket && clientSocket !== ws) {
        clientSocket.send(JSON.stringify({ type: 'error', message: 'Another client connected. This connection is closed.' }));
        clientSocket.close();
      }
      clientSocket = ws;
      console.log('📱 Client connected');
      // Notify host that a client is ready and to create a fresh offer
      if (hostSocket && hostSocket.readyState === 1) {
        hostSocket.send(JSON.stringify({ type: 'client-ready', reset: true }));
      }
      // Notify client that a host exists (if one is already connected)
      if (hostSocket && hostSocket.readyState === 1) {
        ws.send(JSON.stringify({ type: 'host-ready' }));
      }
      return;
    }

    // ── Signaling message routing ───────────────────────────────
    if (!data.type) {
      console.error('❌ Message missing "type" field');
      return;
    }

    switch (data.type) {
      case 'offer':
        // Host → Client
        if (hostSocket === ws && clientSocket && clientSocket.readyState === 1) {
          clientSocket.send(JSON.stringify(data));
          console.log('📤 offer → client');
        } else {
          console.error('❌ Offer from non-host or client not connected');
        }
        break;

      case 'answer':
        // Client → Host
        if (clientSocket === ws && hostSocket && hostSocket.readyState === 1) {
          hostSocket.send(JSON.stringify(data));
          console.log('📤 answer → host');
        } else {
          console.error('❌ Answer from non-client or host not connected');
        }
        break;

      case 'candidate':
        // Either → Other
        if (hostSocket && clientSocket && hostSocket.readyState === 1 && clientSocket.readyState === 1) {
          const target = ws === hostSocket ? clientSocket : hostSocket;
          target.send(JSON.stringify(data));
          console.log(`📤 candidate → ${ws === hostSocket ? 'client' : 'host'}`);
        } else {
          console.error('❌ Candidate sent but both sides not connected');
        }
        break;

      default:
        console.error(`❌ Unknown message type: ${data.type}`);
    }
  });

  ws.on('close', () => {
    if (ws === hostSocket) {
      console.log('🎥 Host disconnected');
      hostSocket = null;
      if (clientSocket && clientSocket.readyState === 1) {
        clientSocket.send(JSON.stringify({ type: 'host-disconnected' }));
      }
    } else if (ws === clientSocket) {
      console.log('📱 Client disconnected');
      clientSocket = null;
      if (hostSocket && hostSocket.readyState === 1) {
        hostSocket.send(JSON.stringify({ type: 'client-disconnected' }));
      }
    } else {
      console.log('🔌 Unknown connection closed');
    }
  });

  ws.on('error', (err) => {
    console.error('❌ WebSocket error:', err.message);
  });

  console.log('🔌 New WebSocket connection');
});

// ── Start server ────────────────────────────────────────────────────
httpsServer.listen(PORT, HOST, () => {
  const addr = httpsServer.address();
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log(`║  LocalCam Signaling Server                       ║`);
  console.log(`║  Running on https://${addr.address === '0.0.0.0' ? 'localhost' : addr.address}:${addr.port}  ║`);
  console.log(`║                                                  ║`);
  console.log(`║  Host:  https://localhost:${addr.port}/host      ║`);
  console.log(`║  Client: https://localhost:${addr.port}/client   ║`);
  console.log(`║                                                  ║`);
  console.log(`║  Accept the self-signed cert warning in browser  ║`);
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');

  // Auto-open the host page in default browser
  const hostUrl = `https://localhost:${addr.port}/host`;
  console.log(`🌐 Opening ${hostUrl}...`);
  exec(`start ${hostUrl}`, (error) => {
    if (error) {
      console.error(`⚠️  Could not open browser: ${error.message}`);
    }
  });
});

// ── Graceful shutdown ───────────────────────────────────────────────
function gracefulShutdown() {
  console.log('\n⏹️  Shutting down server...');
  
  // Close WebSocket server
  wss.close();
  
  // Close HTTP server
  httpsServer.close(() => {
    console.log('Server closed.');
    process.exit(0);
  });
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
