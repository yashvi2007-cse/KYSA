import React, { useEffect, useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import {
  Camera, Upload, RotateCw, ZoomIn, ZoomOut, Flashlight, RefreshCw, X, Check, Crop,
} from 'lucide-react';

export default function CameraCaptureModal({ open, onClose, title = 'Capture Image', onComplete }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [mode, setMode] = useState('camera'); // 'camera' | 'edit'
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const [rawImageSrc, setRawImageSrc] = useState('');
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [cropMargin, setCropMargin] = useState(0); // 0% to 25% trim
  const [ocrProgress, setOcrProgress] = useState(0);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('camera');
    setRawImageSrc('');
    setRotation(0);
    setZoom(1);
    setCropMargin(0);
    setCameraError('');
    setOcrProgress(0);
    initDevices();

    return () => stopStream();
  }, [open]);

  async function initDevices() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable (requires HTTPS or supported browser). You can upload an image from gallery.');
      return;
    }
    try {
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      tempStream.getTracks().forEach((t) => t.stop());
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      setDevices(list);
      if (list.length > 0) {
        const rear = list.find((d) => /back|rear|environment/i.test(d.label));
        setDeviceId(rear ? rear.deviceId : list[0].deviceId);
      }
    } catch {
      setCameraError('Camera permission denied or no camera found. Use "Upload from Gallery" below.');
    }
  }

  useEffect(() => {
    if (!open || mode !== 'camera' || !deviceId) return;
    startStream(deviceId);
    return () => stopStream();
  }, [open, mode, deviceId]);

  async function startStream(targetId) {
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: targetId }, width: { ideal: 1600 }, height: { ideal: 1200 } },
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities ? track.getCapabilities() : {};
      setTorchSupported(Boolean(caps.torch));
      setTorchOn(false);
    } catch {
      setCameraError('Could not start selected camera. Try switching camera or upload an image.');
    }
  }

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    setRawImageSrc(canvas.toDataURL('image/jpeg', 0.92));
    stopStream();
    setMode('edit');
  }

  function handleGalleryUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setRawImageSrc(String(reader.result));
      stopStream();
      setMode('edit');
    };
    reader.readAsDataURL(file);
  }

  async function processAndRunOcr() {
    if (!rawImageSrc) return;
    setProcessing(true);
    setOcrProgress(5);
    try {
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = rawImageSrc;
      });

      const canvas = document.createElement('canvas');
      const swap = rotation % 180 !== 0;
      const baseW = swap ? img.height : img.width;
      const baseH = swap ? img.width : img.height;

      const trimX = baseW * (cropMargin / 100);
      const trimY = baseH * (cropMargin / 100);
      canvas.width = Math.max(200, Math.round(baseW - trimX * 2));
      canvas.height = Math.max(200, Math.round(baseH - trimY * 2));

      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(zoom, zoom);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);

      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));

      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text') {
            setOcrProgress(Math.max(10, Math.round(m.progress * 100)));
          }
        },
      });
      const { data } = await worker.recognize(blob);
      await worker.terminate();

      onComplete({
        blob,
        previewUrl: canvas.toDataURL('image/jpeg', 0.9),
        extractedText: (data.text || '').trim(),
        confidence: Math.round(data.confidence || 0),
      });
    } catch (err) {
      setCameraError(err.message || 'OCR processing failed');
    } finally {
      setProcessing(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-[#F7FBFB] border border-[#DCE9EA] rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden my-4">
        <div className="px-5 py-4 border-b border-[#DCE9EA] bg-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-[#159B91]" />
            <h3 className="font-bold text-[#111827]">{title}</h3>
          </div>
          <button onClick={() => { stopStream(); onClose(); }} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#E7F4F4]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cameraError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">{cameraError}</div>
          )}

          {mode === 'camera' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {devices.length > 0 && (
                  <select
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    className="flex-1 border rounded-xl px-3 py-2 text-xs"
                  >
                    {devices.map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>
                    ))}
                  </select>
                )}
                {devices.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = devices.findIndex((d) => d.deviceId === deviceId);
                      setDeviceId(devices[(idx + 1) % devices.length].deviceId);
                    }}
                    className="px-3 py-2 rounded-xl bg-white border border-[#DCE9EA] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#159B91]" /> Switch
                  </button>
                )}
                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 ${
                      torchOn ? 'bg-[#159B91] text-white border-[#159B91]' : 'bg-white border-[#DCE9EA] text-[#111827]'
                    }`}
                  >
                    <Flashlight className="w-3.5 h-3.5" /> {torchOn ? 'Flash On' : 'Flash'}
                  </button>
                )}
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center border border-[#DCE9EA]">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="px-4 py-2.5 rounded-xl bg-white border border-[#DCE9EA] hover:border-[#159B91] text-xs font-bold text-[#111827] cursor-pointer inline-flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#159B91]" /> Upload from Gallery
                  <input type="file" accept="image/*" onChange={handleGalleryUpload} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={capturePhoto}
                  disabled={!devices.length}
                  className="px-6 py-2.5 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40"
                >
                  <Camera className="w-4 h-4" /> Capture Photo
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="relative rounded-2xl overflow-hidden bg-slate-900 h-72 flex items-center justify-center border border-[#DCE9EA]">
                <img
                  src={rawImageSrc}
                  alt="Preview"
                  style={{
                    transform: `rotate(${rotation}deg) scale(${zoom})`,
                    clipPath: `inset(${cropMargin}% ${cropMargin}% ${cropMargin}% ${cropMargin}%)`,
                  }}
                  className="max-h-full max-w-full object-contain transition-transform duration-150"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 justify-between bg-white p-3 rounded-2xl border border-[#DCE9EA]">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} className="px-3 py-1.5 rounded-xl bg-[#F7FBFB] border border-[#DCE9EA] text-xs font-semibold inline-flex items-center gap-1">
                    <RotateCw className="w-3.5 h-3.5 text-[#159B91]" /> Rotate
                  </button>
                  <button type="button" onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))} className="px-2.5 py-1.5 rounded-xl bg-[#F7FBFB] border border-[#DCE9EA] text-xs font-semibold">
                    <ZoomIn className="w-4 h-4 text-[#159B91]" />
                  </button>
                  <button type="button" onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))} className="px-2.5 py-1.5 rounded-xl bg-[#F7FBFB] border border-[#DCE9EA] text-xs font-semibold">
                    <ZoomOut className="w-4 h-4 text-[#159B91]" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs text-[#52647A]">
                  <Crop className="w-3.5 h-3.5 text-[#159B91]" />
                  <span>Crop: {cropMargin}%</span>
                  <input type="range" min="0" max="25" value={cropMargin} onChange={(e) => setCropMargin(Number(e.target.value))} className="w-24" />
                </div>
              </div>

              {processing && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-[#159B91]">
                    <span>Running OCR text extraction...</span>
                    <span>{ocrProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#DCE9EA] overflow-hidden">
                    <div className="h-full bg-[#159B91] transition-all" style={{ width: `${ocrProgress}%` }} />
                  </div>
                </div>
              )}

              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => { setMode('camera'); setRawImageSrc(''); }}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#DCE9EA] text-xs font-bold text-[#111827]"
                >
                  Retake / Choose Another
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={processAndRunOcr}
                  className="px-6 py-2.5 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  <Check className="w-4 h-4" /> {processing ? 'Extracting...' : 'Extract & Analyze'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
