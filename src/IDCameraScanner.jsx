import React, { useEffect, useRef, useState } from 'react';
import { X, Upload } from 'lucide-react';
import { decodeQRFromCanvas } from './idScanner';

// Live camera view that captures the ID automatically once the frame is
// steady, sharp and well lit. QR-based IDs are finished as soon as the QR reads.

const TICK_MS = 220;
const STABLE_TICKS_NEEDED = 3; // ~0.7 s of holding still, then it captures by itself
const QR_FALLBACK_TICKS = 8; // QR IDs: after ~1.8 s steady without a QR read, ask the user to move closer
const ANALYSIS_WIDTH = 320;

// Card proportions: ID-1 cards are 85.6 x 54 mm; a passport photo page is about 125 x 88 mm.
const aspectFor = (idType) => (idType.method === 'mrz' ? 1.42 : 1.586);

function measureFrame(context, width, height, previous) {
  const { data } = context.getImageData(0, 0, width, height);
  const gray = new Float32Array(width * height);
  let brightness = 0;
  for (let index = 0, pixel = 0; index < data.length; index += 4, pixel += 1) {
    const value = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
    gray[pixel] = value;
    brightness += value;
  }
  brightness /= gray.length;

  // Sharpness: variance of the Laplacian. Blurry or empty frames score low.
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const laplacian = 4 * gray[index] - gray[index - 1] - gray[index + 1] - gray[index - width] - gray[index + width];
      sum += laplacian;
      sumSquares += laplacian * laplacian;
      count += 1;
    }
  }
  const mean = sum / count;
  const sharpness = sumSquares / count - mean * mean;

  // Motion: mean absolute difference from the previous frame.
  let motion = Infinity;
  if (previous && previous.length === gray.length) {
    let difference = 0;
    for (let index = 0; index < gray.length; index += 4) difference += Math.abs(gray[index] - previous[index]);
    motion = difference / (gray.length / 4);
  }
  return { gray, brightness, sharpness, motion };
}

export default function IDCameraScanner({ idType, busy, busyMessage, progress, onCapture, onQRData, onClose, onUploadInstead }) {
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const stateRef = useRef({ previous: null, stableTicks: 0, startedAt: 0, working: false, cooldownUntil: 0 });
  const [cameraError, setCameraError] = useState('');
  const [hint, setHint] = useState('Starting camera...');
  const [readiness, setReadiness] = useState('idle'); // idle | adjusting | steady
  const [steadyProgress, setSteadyProgress] = useState(0); // 0..1 until the automatic capture
  const [guide, setGuide] = useState(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  // Keep the latest callbacks so the camera loop never uses stale form state.
  const onCaptureRef = useRef(onCapture);
  onCaptureRef.current = onCapture;
  const onQRDataRef = useRef(onQRData);
  onQRDataRef.current = onQRData;

  const aspect = aspectFor(idType);

  // Position of the guide frame inside the container, in CSS pixels.
  const computeGuide = () => {
    const container = containerRef.current;
    if (!container) return null;
    const { clientWidth: width, clientHeight: height } = container;
    const guideWidth = Math.min(width * 0.9, height * 0.72 * aspect);
    const guideHeight = guideWidth / aspect;
    return { x: (width - guideWidth) / 2, y: (height - guideHeight) / 2, width: guideWidth, height: guideHeight, containerWidth: width, containerHeight: height };
  };

  // Map the guide frame onto video pixels (the video uses object-fit: cover).
  const guideInVideo = () => {
    const video = videoRef.current;
    const box = computeGuide();
    if (!video?.videoWidth || !box) return null;
    const scale = Math.max(box.containerWidth / video.videoWidth, box.containerHeight / video.videoHeight);
    const offsetX = (box.containerWidth - video.videoWidth * scale) / 2;
    const offsetY = (box.containerHeight - video.videoHeight * scale) / 2;
    // Small margin so card edges are not clipped.
    const margin = 0.04;
    const x = (box.x - box.width * margin - offsetX) / scale;
    const y = (box.y - box.height * margin - offsetY) / scale;
    const width = (box.width * (1 + margin * 2)) / scale;
    const height = (box.height * (1 + margin * 2)) / scale;
    const clampedX = Math.max(0, x);
    const clampedY = Math.max(0, y);
    return {
      x: clampedX,
      y: clampedY,
      width: Math.min(video.videoWidth - clampedX, width),
      height: Math.min(video.videoHeight - clampedY, height),
    };
  };

  const grabGuideRegion = (targetWidth) => {
    const video = videoRef.current;
    const region = guideInVideo();
    if (!region) return null;
    const scale = targetWidth ? Math.min(1, targetWidth / region.width) : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(region.width * scale);
    canvas.height = Math.round(region.height * scale);
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('This browser cannot open the camera. Upload a photo instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        // Ask for continuous autofocus where the browser supports it.
        const [track] = stream.getVideoTracks();
        if (track?.getCapabilities?.().focusMode?.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        stateRef.current.startedAt = performance.now();
        setGuide(computeGuide());
        setHint(idType.method === 'qr' ? 'Fit the ID inside the frame. It scans as soon as the QR code is read.' : 'Fit the ID inside the frame and hold still.');
        timerRef.current = window.setTimeout(tick, TICK_MS);
      } catch (error) {
        const denied = error?.name === 'NotAllowedError' || error?.name === 'SecurityError';
        setCameraError(denied
          ? 'Camera access was blocked. Allow the camera in your browser settings, or upload a photo instead.'
          : 'The camera could not be opened. Upload a photo instead.');
      }
    };

    const tick = async () => {
      if (cancelled) return;
      const state = stateRef.current;
      try {
        if (!busyRef.current && !state.working && performance.now() >= state.cooldownUntil) {
          await analyse();
        }
      } finally {
        if (!cancelled) timerRef.current = window.setTimeout(tick, TICK_MS);
      }
    };

    const capture = async () => {
      const state = stateRef.current;
      state.working = true;
      setHint('Got it. Reading your ID...');
      try {
        const canvas = grabGuideRegion();
        if (!canvas) return;
        const accepted = await onCaptureRef.current(canvas);
        if (!accepted && !cancelled) {
          setHint('Name not clear yet. Bring the ID closer so it fills the whole frame, away from glare.');
          state.cooldownUntil = performance.now() + 1200;
        }
      } finally {
        state.stableTicks = 0;
        state.previous = null;
        state.working = false;
        setSteadyProgress(0);
      }
    };

    const analyse = async () => {
      const state = stateRef.current;
      const small = grabGuideRegion(ANALYSIS_WIDTH);
      if (!small) return;

      if (idType.method === 'qr') {
        const qrCanvas = grabGuideRegion(1000);
        const raw = qrCanvas ? await decodeQRFromCanvas(qrCanvas).catch(() => '') : '';
        if (raw && !cancelled) {
          state.working = true;
          setHint('QR code read.');
          try {
            if (await onQRDataRef.current(raw, grabGuideRegion())) return;
            setHint('That QR code is not a National ID code. Keep the National ID QR inside the frame.');
            state.cooldownUntil = performance.now() + 1500;
          } finally {
            state.working = false;
          }
        }
      }

      const { gray, brightness, sharpness, motion } = measureFrame(small.getContext('2d', { willReadFrequently: true }), small.width, small.height, state.previous);
      state.previous = gray;

      // Become a little more forgiving the longer the user holds the camera.
      const elapsedSeconds = (performance.now() - state.startedAt) / 1000;
      const sharpnessNeeded = Math.max(18, 60 - elapsedSeconds * 5);

      let message = '';
      if (brightness < 45) message = 'Too dark. Move to a brighter spot.';
      else if (brightness > 235) message = 'Too bright or glare. Tilt the ID slightly.';
      else if (motion > 9) message = 'Hold still...';
      else if (sharpness < sharpnessNeeded) message = 'Move closer or wait for the camera to focus.';

      if (message) {
        state.stableTicks = 0;
        setReadiness('adjusting');
        setSteadyProgress(0);
        setHint(message);
        return;
      }

      state.stableTicks += 1;
      setReadiness('steady');
      const needed = idType.method === 'qr' ? QR_FALLBACK_TICKS : STABLE_TICKS_NEEDED;
      setSteadyProgress(Math.min(1, state.stableTicks / needed));
      if (idType.method === 'qr') {
        // National ID: only the QR code is accurate, so never guess from the printed text here.
        setSteadyProgress(0);
        setHint(state.stableTicks < needed
          ? 'Looking for the QR code... keep holding still.'
          : 'QR code not found yet. Bring the ID closer so the QR code is big and sharp.');
        return;
      }
      if (state.stableTicks < needed) {
        setHint('Looks good. Hold still...');
        return;
      }
      await capture();
    };

    start();
    const handleResize = () => setGuide(computeGuide());
    window.addEventListener('resize', handleResize);

    return () => {
      cancelled = true;
      window.clearTimeout(timerRef.current);
      window.removeEventListener('resize', handleResize);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idType.id]);

  const frameColor = busy ? '#ffcc00' : readiness === 'steady' ? '#22c55e' : '#ffffff';

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={`Scan your ${idType.name} with the camera`}>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{idType.name}</p>
          <p className="text-[11px] text-white/70">Scans automatically when the ID is clear</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Close camera">
          <X size={20} />
        </button>
      </div>

      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full object-cover" />

        {guide && !cameraError && (
          <div
            className="pointer-events-none absolute rounded-xl transition-[border-color] duration-200"
            style={{
              left: guide.x,
              top: guide.y,
              width: guide.width,
              height: guide.height,
              border: `3px solid ${frameColor}`,
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
            }}
          >
            {/* Fills up while the ID is held steady; it captures by itself when full. */}
            <div className="absolute inset-x-0 -bottom-4 mx-auto h-1.5 w-2/3 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-[#22c55e] transition-[width] duration-200"
                style={{ width: `${(busy ? 1 : steadyProgress) * 100}%` }}
              />
            </div>
            {idType.method === 'mrz' && (
              <div className="absolute inset-x-3 bottom-3 h-[22%] rounded border border-dashed border-white/60" />
            )}
          </div>
        )}

        {cameraError && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
            <p className="max-w-sm text-sm leading-6">{cameraError}</p>
          </div>
        )}
      </div>

      <div className="space-y-3 px-4 pb-6 pt-3">
        <p aria-live="polite" className="min-h-[2.5rem] text-center text-sm font-semibold">
          {busy ? (busyMessage || 'Reading your ID...') : cameraError ? '' : hint}
        </p>
        {busy && (
          <div className="mx-auto h-1.5 max-w-sm overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-[#ffcc00] transition-all" style={{ width: `${progress || 5}%` }} />
          </div>
        )}
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={onUploadInstead}
            className="flex items-center gap-2 rounded-md border border-white/30 px-4 py-2.5 text-xs font-bold hover:bg-white/10"
          >
            <Upload size={15} /> Upload photo
          </button>
        </div>
      </div>
    </div>
  );
}
