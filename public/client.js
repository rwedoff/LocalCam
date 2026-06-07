/**
 * LocalCam — Client (Phone/Tablet)
 *
 * Connects to the host via WebRTC and displays the remote video stream.
 * Minimal UI — full-screen video with native controls for audio unmute.
 */

(function () {
  'use strict';

  // ── DOM refs ──────────────────────────────────────────────────────
  const streamEl = document.getElementById('stream');
  const overlay = document.getElementById('overlay');
  const overlayText = document.getElementById('overlay-text');
  const errorEl = document.getElementById('error');

  // ── State ─────────────────────────────────────────────────────────
  let peerConnection = null;
  let ws = null;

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
      setOverlay('connecting', 'Registering as client...');
      ws.send(JSON.stringify({ type: 'register-client' }));
    };

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      handleMessage(data);
    };

    ws.onclose = () => {
      setOverlay('error', 'Signaling connection lost. Reconnecting...');
      setTimeout(connectWebSocket, 2000);
    };

    ws.onerror = () => {
      setOverlay('error', 'WebSocket error');
    };
  }

  // ── Signaling message handler ─────────────────────────────────────
  function handleMessage(data) {
    switch (data.type) {
      case 'host-ready':
        setOverlay('connecting', 'Host is ready — establishing connection...');
        break;

      case 'host-disconnected':
        setOverlay('error', 'Host disconnected');
        break;

      case 'offer':
        handleOffer(data.offer);
        break;

      case 'candidate':
        handleCandidate(data.candidate);
        break;

      case 'error':
        setOverlay('error', data.message);
        break;

      default:
        console.log('Client: unknown message', data.type);
    }
  }

  // ── WebRTC: Client handles host offer ─────────────────────────────
  async function handleOffer(offer) {
    try {
      peerConnection = new RTCPeerConnection(iceConfig);

      // ICE candidate forwarding
      peerConnection.onicecandidate = (event) => {
        if (event.candidate && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'candidate',
            candidate: event.candidate,
          }));
        }
      };

      // Receive remote stream
      peerConnection.ontrack = (event) => {
        streamEl.srcObject = event.streams[0];
        setOverlay('hidden', '');
        console.log('Client: received stream', event.streams[0].getTracks().length, 'tracks');
      };

      // Set remote description (host's offer)
      await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

      // Create and send answer
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);

      // Wait for ICE gathering
      await new Promise((resolve) => {
        if (peerConnection.iceGatheringState === 'complete') {
          resolve();
        } else {
          peerConnection.onicegatheringstatechange = () => {
            if (peerConnection.iceGatheringState === 'complete') {
              resolve();
            }
          };
          setTimeout(resolve, 2000);
        }
      });

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
          type: 'answer',
          answer: peerConnection.localDescription,
        }));
      }
    } catch (err) {
      console.error('Client: WebRTC error', err);
      setOverlay('error', 'Connection failed: ' + err.message);
    }
  }

  // ── WebRTC: Client handles host candidate ─────────────────────────
  function handleCandidate(candidate) {
    peerConnection.addIceCandidate(new RTCIceCandidate(candidate))
      .catch((err) => {
        console.error('Client: failed to add ICE candidate', err);
      });
  }

  // ── UI helpers ────────────────────────────────────────────────────
  function setOverlay(state, text) {
    if (state === 'hidden') {
      overlay.classList.add('hidden');
    } else {
      overlay.classList.remove('hidden');
      overlayText.textContent = text;
      if (state === 'error') {
        overlayText.style.color = '#ef5350';
      } else {
        overlayText.style.color = '#888';
      }
    }
  }

  // ── Start ─────────────────────────────────────────────────────────
  connectWebSocket();
})();
