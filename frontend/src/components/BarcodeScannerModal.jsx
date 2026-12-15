import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, RefreshCw, X, Upload } from 'lucide-react';

export default function BarcodeScannerModal({ open, onClose, onDetected }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCameraReady(false);
    setError('');

    async function initCameras() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (active) setError('Camera API unavailable in this browser. Enter barcode manually or upload a barcode image.');
        return;
      }
      try {
        // Request camera permission first so deviceIds and labels are populated
        const permStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        permStream.getTracks().forEach((t) => t.stop());

        const list = await BrowserMultiFormatReader.listVideoInputDevices();
        if (!active) return;
        setDevices(list);
        if (list.length > 0) {
          const rear = list.find((d) => /back|rear|environment/i.test(d.label));
          setSelectedDeviceId((rear ? rear.deviceId : list[0].deviceId) || 'default');
          setCameraReady(true);
        } else {
          setError('No camera detected. Enter the barcode manually, upload an image, or use a USB scanner.');
        }
      } catch {
        if (active) setError('Camera permission denied or unavailable. Enter barcode manually or upload an image below.');
      }
    }

    initCameras();
    return () => {
      active = false;
      stopScanner();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !cameraReady) return;
    let active = true;
    const reader = new BrowserMultiFormatReader();

    async function start() {
      stopScanner();
      try {
        const targetId = selectedDeviceId === 'default' ? undefined : selectedDeviceId;
        const controls = await reader.decodeFromVideoDevice(
          targetId,
          videoRef.current,
          (result) => {
            if (result && active) {
              const code = result.getText();
              stopScanner();
              onDetected(code);
            }
          }
        );
        controlsRef.current = controls;
      } catch {
        if (active) setError('Unable to start selected camera. Try switching camera or enter barcode manually.');
      }
    }

    start();
    return () => {
      active = false;
      stopScanner();
    };
  }, [open, cameraReady, selectedDeviceId]);

  function stopScanner() {
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // ignore
      }
      controlsRef.current = null;
    }
  }

  function switchCamera() {
    if (devices.length < 2) return;
    const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const next = devices[(idx + 1) % devices.length];
    setSelectedDeviceId(next.deviceId || 'default');
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    const reader = new BrowserMultiFormatReader();
    const url = URL.createObjectURL(file);
    try {
      const result = await reader.decodeFromImageUrl(url);
      if (result) {
        stopScanner();
        onDetected(result.getText());
      } else {
        setError('Could not detect a barcode in that image. Try entering the number manually.');
      }
    } catch {
      setError('No readable barcode found in the uploaded image.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white border border-[#DCE9EA] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE9EA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-6 h-6 text-[#159B91]" strokeWidth={2.5} />
            <h3 className="font-bold text-[#111827]">Scan Medicine Barcode</h3>
          </div>
          <button onClick={() => { stopScanner(); onClose(); }} className="p-1.5 rounded-lg text-[#52647A] hover:bg-[#DCE9EA]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {devices.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="flex-1 text-sm border rounded-xl px-3 py-2"
              >
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId || 'default'}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
              {devices.length > 1 && (
                <button
                  type="button"
                  onClick={switchCamera}
                  className="px-3 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] hover:bg-[#E7F4F4] text-sm font-medium inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-4 h-4 text-[#159B91]" /> Switch
                </button>
              )}
            </div>
          )}

          <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-[#DCE9EA] aspect-video flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline autoPlay />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-[#20A99D] shadow-[0_0_10px_#159B91]" />
          </div>

          {error && <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">{error}</p>}

          <div className="flex items-center justify-between gap-2">
            <label className="px-3 py-2 rounded-xl bg-[#F7FBFB] border border-[#DCE9EA] hover:border-[#159B91] text-xs font-semibold text-[#111827] cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-4 h-4 text-[#159B91]" /> Scan from Image
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
            <span className="text-[11px] text-[#52647A]">Supports EAN-13, Code-128, QR</span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) {
                stopScanner();
                onDetected(manualCode.trim());
                setManualCode('');
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or type / USB-scan EAN-13 barcode..."
              className="flex-1 border rounded-xl px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white text-sm font-bold"
            >
              Lookup
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
