/**
 * LocalCam — Host Client (Laptop)
 *
 * Captures webcam + mic, establishes WebRTC peer connection with the
 * client (phone), and routes signaling over WebSocket.
 */

(function () {
  'use strict';

  // ── DOM refs ──────────────────────────────────────────────────────
  const preview = document.getElementById('preview');
  const statusEl = document.getElementById('status');
  const btnStart = document.getElementById('btn-start');
  const btnStop = document.getElementById('btn-stop');
  const clientUrlEl = document.getElementById('client-url');

  // ── State ─────────────────────────────────────────────────────────
  let localStream = null;
  let peerConnection = null;
  let ws = null;
  let isRunning = false;

  // ── ICE config — host candidates only (pure local network) ────────
  const iceConfig = {
    iceServers: [],
    iceCandidatePoolSize: 10,
  };

  // ── WebSocket ─────────────────────────────────────────────────────
  function connectWebSocket() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${location.host}`);

    ws.onopen = () => {
      setStatus('connecting', 'Registering as host...');
      ws.send(JSON.stringify({ type: 'register-host' }));
      // Now that socket is open, create the peer connection and offer
      createPeer();
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleMessage(data);
    };

    ws.onclose = () => {
      if (isRunning) {
        setStatus('error', 'Signaling connection lost. Reconnecting...');
        setTimeout(connectWebSocket, 2000);
      }
    };

    ws.onerror = () => {
      setStatus('error', 'WebSocket error');
    };
  }

  // ── Signaling message handler ─────────────────────────────────────
  function handleMessage(data) {
    switch (data.type) {
      case 'client-ready':
        // If reset flag is set, close old connection and create a fresh one
        if (data.reset && peerConnection) {
          peerConnection.close();
          peerConnection = null;
        }
        // Create new peer connection if we don't have one
        if (!peerConnection && localStream) {
          createPeer();
        }
        setStatus('connected', 'Client connected — streaming');
        break;

      case 'client-disconnected':
        setStatus('disconnected', 'Client disconnected');
        // Close the peer connection so we can create a fresh one for the next client
        if (peerConnection) {
          peerConnection.close();
          peerConnection = null;
        }
        break;

      case 'offer':
        handleOffer(data.offer);
        break;

      case 'answer':
        handleAnswer(data.answer);
        break;

      case 'candidate':
        handleCandidate(data.candidate);
        break;

      case 'error':
        setStatus('error', data.message);
        break;

      default:
        console.log('Host: unknown message', data.type);
    }
  }

  // ── WebRTC: Host creates offer ────────────────────────────────────
  async function createPeer() {
    peerConnection = new RTCPeerConnection(iceConfig);

    // Add local tracks
    localStream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, localStream);
    });

    // Show preview
    preview.srcObject = localStream;

    // ICE candidate forwarding
    peerConnection.onicecandidate = (event) => {
      if (event.candidate && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'candidate',
          candidate: event.candidate,
        }));
      }
    };

    // When remote stream arrives (not used on host, but good to have)
    peerConnection.ontrack = (event) => {
      console.log('Host: received remote track', event.track.kind);
    };

    // Create and send offer
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    // Wait for ICE gathering to complete (so we send full candidate list)
    await new Promise((resolve) => {
      if (peerConnection.iceGatheringState === 'complete') {
        resolve();
      } else {
        peerConnection.onicegatheringstatechange = () => {
          if (peerConnection.iceGatheringState === 'complete') {
            resolve();
          }
        };
        // Timeout after 2s to avoid hanging
        setTimeout(resolve, 2000);
      }
    });

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'offer',
        offer: peerConnection.localDescription,
      }));
      setStatus('connecting', 'Waiting for client to answer...');
    }
  }

  // ── WebRTC: Host handles client answer ────────────────────────────
  function handleAnswer(answer) {
    peerConnection.setRemoteDescription(new RTCSessionDescription(answer))
      .then(() => {
        console.log('Host: peer connection established');
      })
      .catch((err) => {
        console.error('Host: failed to set remote description', err);
        setStatus('error', 'Failed to connect: ' + err.message);
      });
  }

  // ── WebRTC: Host handles client candidate ─────────────────────────
  function handleCandidate(candidate) {
    peerConnection.addIceCandidate(new RTCIceCandidate(candidate))
      .catch((err) => {
        console.error('Host: failed to add ICE candidate', err);
      });
  }

  // ── Start camera ──────────────────────────────────────────────────
  async function startCamera() {
    try {
      setStatus('connecting', 'Requesting camera access...');
      localStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
        audio: true,
      });

      isRunning = true;
      btnStart.disabled = true;
      btnStop.disabled = false;
      connectWebSocket();
      // createPeer will be called from connectWebSocket once it's open
    } catch (err) {
      console.error('Host: camera error', err);
      setStatus('error', 'Camera error: ' + err.message);
    }
  }

  // ── Stop ──────────────────────────────────────────────────────────
  function stop() {
    isRunning = false;

    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }

    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
      localStream = null;
    }

    if (ws) {
      ws.close();
      ws = null;
    }

    preview.srcObject = null;
    btnStart.disabled = false;
    btnStop.disabled = true;
    setStatus('disconnected', 'Stopped');
  }

  // ── UI helpers ────────────────────────────────────────────────────
  function setStatus(state, text) {
    statusEl.className = `status ${state}`;
    statusEl.textContent = text;
  }

  // Show client URL
  const protocol = location.protocol;
  const host = location.host;
  clientUrlEl.innerHTML = `<code>${protocol}//${host}/client</code>`;

  // Fetch and display the mobile hotspot URL for phone clients
  fetch('/api/hotspot-ip')
    .then(res => res.json())
    .then(data => {
      const hotspotUrl = `https://${data.ip}:3000/client`;
      clientUrlEl.innerHTML = `
        <div style="margin-bottom: 0.5rem;">Local (this computer):<br><code>${protocol}//${host}/client</code></div>
        <div>Mobile Hotspot (on phone):<br><code>${hotspotUrl}</code></div>
      `;
    })
    .catch(err => {
      console.error('Could not fetch hotspot IP:', err);
      clientUrlEl.innerHTML = `<code>${protocol}//${host}/client</code>`;
    });

  // ── Event listeners ───────────────────────────────────────────────
  btnStart.addEventListener('click', startCamera);
  btnStop.addEventListener('click', stop);
})();
