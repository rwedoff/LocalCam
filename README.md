# LocalCam

Zero-overhead local video streaming — laptop webcam → phone browser via WebRTC.

The Node.js server acts **only as a signaling relay** (passing small JSON messages). All video/audio streams directly browser-to-browser over your local network.

---

## Architecture

```
Laptop (Host)  ──WebRTC media──→  Phone (Client)
     ↑                                  ↑
     └────── WSS signaling (JSON) ──────┘
                    (Node server)
```

- **Host** (`/host`): Captures webcam + mic, creates WebRTC offer
- **Client** (`/client`): Receives WebRTC answer, displays full-screen video
- **Server**: Serves static HTML + routes signaling messages via WSS

---

## System Requirements

- **Node.js**: 16 or higher
- **npm**: 7 or higher (included with Node.js)
- **Operating System**: Windows 10/11, macOS (10.14+), or Linux
- **Network**: Local network or WiFi hotspot
- **Browser**: Modern browser with WebRTC support (Chrome, Firefox, Safari, Edge)
  - Must support `getUserMedia()` and `RTCPeerConnection`
- **Hardware**: Webcam and microphone (for streaming)

### Windows-Specific Requirements

- PowerShell (built-in on Windows 10/11)
- Administrator privileges (for firewall and hotspot management with `start.ps1`)
- Active Wi-Fi adapter (for Mobile Hotspot functionality)

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Generate SSL certificate

```bash
npm run setup
```

This creates `server.key` and `server.cert` (gitignored). Re-run with `npm run setup -- --force` to regenerate.

### 3. Start the server

#### On Windows (Recommended)

Use the automated startup script to handle firewall, hotspot, and server startup:

```bash
powershell -ExecutionPolicy Bypass -File start.ps1
```

This script will:
- Request administrator privileges (if not already running as admin)
- Disable Windows Firewall temporarily
- Enable Mobile Hotspot
- Start the Node.js server
- **Automatically re-enable Windows Firewall** when you exit or press Ctrl+C

**Individual scripts** (if you need manual control):
- `.\enableFirewall.ps1` — Open port 3000 and restore firewall protections
- `.\disableFirewall.ps1` — Remove firewall rules
- `.\enableHotspot.ps1` — Turn on Mobile Hotspot

#### On macOS/Linux

```bash
npm start
```

For auto-reload during development:

```bash
npm run dev
```

### 4. Find your laptop's IP address

- **Windows**: Open Command Prompt and run:
  ```cmd
  ipconfig
  ```
  Look for "IPv4 Address" under your active network adapter (typically `192.168.x.x`)

- **macOS**: Run:
  ```bash
  ipconfig getifaddr en0
  ```
  (or `en1` for USB connection)

### 5. Connect your phone

1. On your phone, join your laptop's WiFi hotspot (or use the same local network)
2. On your phone's browser, visit:
   ```
   https://<laptop-ip>:3000/client
   ```
   (Example: `https://192.168.1.100:3000/client`)
3. Accept the self-signed certificate warning (tap **Advanced** → **Proceed** or **Accept Risk**)

### 6. Start streaming

1. On your laptop, open `https://localhost:3000/host`
2. Click **Start Camera** and allow camera/mic access
3. Your phone should show the live feed within a few seconds

---

## Windows Setup & Administration

### Requirements

- **Administrator privileges** required (to manage firewall and hotspot)
- PowerShell (built-in on Windows 10/11)
- Node.js 16+ with npm

### Automatic Startup (Recommended)

The `start.ps1` script automates the entire Windows setup process:

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1
```

**What it does:**
1. Checks for administrator privileges (re-runs with elevation if needed)
2. Disables Windows Firewall for accessibility
3. Enables Mobile Hotspot via Windows Runtime APIs
4. Starts the Node.js server
5. **On exit** (including Ctrl+C), automatically re-enables Windows Firewall for security

### Manual Firewall Control

If you prefer to manage the firewall manually:

```powershell
# Open port 3000 for incoming connections
.\enableFirewall.ps1

# Close port 3000 and restore firewall rules
.\disableFirewall.ps1
```

The firewall scripts use Windows `NetFirewallRule` cmdlets to add/remove rules for port 3000. They require administrator privileges.

### Manual Hotspot Control

To enable or disable Mobile Hotspot independently:

```powershell
.\enableHotspot.ps1
```

This script uses Windows Runtime APIs to control the tethering manager. It requires:
- Administrator privileges
- Active Wi-Fi adapter
- 5-second timeout for the operation to complete

### Security Notes

- Disabling the firewall temporarily exposes port 3000 to your network — **only do this on trusted networks**
- The `start.ps1` script re-enables the firewall automatically, even if the server crashes or you press Ctrl+C
- For public/untrusted networks, use `enableFirewall.ps1` to restore protections while keeping the server running

---

## Configuration

Create a `.env` file to customize:

```env
PORT=3000        # Server port (default: 3000)
HOST=0.0.0.0     # Bind address (default: 0.0.0.0)
```

---

## Platform-Specific Notes

### Windows
- Use `start.ps1` for fully automated setup (recommended)
- Firewall and hotspot management is automatic
- PowerShell scripts require administrator privileges
- See [Windows Setup & Administration](#windows-setup--administration) for details

### macOS
- No automatic hotspot management; enable hotspot manually in System Preferences
- Run `npm start` directly in Terminal
- To open the firewall (if needed): `sudo nano /etc/pf.conf`

### Linux
- No hotspot or firewall automation provided
- Run `npm start` directly
- Configure your network and firewall rules manually

---

## Moving to Another Machine

1. Copy the entire project folder (including `node_modules` if you prefer, though `npm install` is recommended)
2. Run `npm install` on the new machine
3. Run `npm run setup` to generate a fresh SSL certificate
4. Start the server:
   - **Windows**: `powershell -ExecutionPolicy Bypass -File start.ps1`
   - **macOS/Linux**: `npm start`

> **Note:** `node_modules` contains platform-specific binaries. It's safer to run `npm install` on the target machine rather than copying `node_modules` across different OS/architecture combinations.

---

## How It Works

### Signaling Flow

1. Host connects via WSS, sends `register-host`
2. Client connects via WSS, sends `register-client`
3. Host captures media, creates `RTCPeerConnection`, generates an `offer`
4. Host sends `offer` → server → client
5. Client creates `RTCPeerConnection`, sets remote description, generates an `answer`
6. Client sends `answer` → server → host
7. Both sides exchange `candidate` (ICE) messages via the server
8. P2P media stream established — no more server involvement

### Why Self-Signed Cert?

Browsers require **Secure Context** (HTTPS) for `getUserMedia` and `RTCPeerConnection`. A self-signed cert works for `localhost` and local IPs — the browser just shows a warning that you accept once.

### No STUN/TURN

Since both devices are on the same local network (hotspot or LAN), WebRTC uses direct `host` ICE candidates. No internet connection or external STUN/TURN servers needed.

---

## Limitations

- **Single client**: One host streams to one client at a time
- **No internet required**: Works entirely on local network/hotspot
- **Browser tab must stay active**: Browsers throttle background tabs
- **Self-signed cert warning**: Expected and harmless for local use

---
