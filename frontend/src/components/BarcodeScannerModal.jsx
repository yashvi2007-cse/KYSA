import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, RefreshCw, X } from 'lucide-react';

export default function BarcodeScannerModal({ open, onClose, onDetected }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;

    async function initCameras() {
      try {
        setError('');
        const list = await BrowserMultiFormatReader.listVideoInputDevices();
        if (!active) return;
        setDevices(list);
        if (list.length > 0) {
          const rear = list.find((d) => /back|rear|environment/i.test(d.label));
          setSelectedDeviceId(rear ? rear.deviceId : list[0].deviceId);
        } else {
          setError('No camera detected. Enter the barcode manually or use a USB barcode scanner.');
        }
      } catch {
        if (active) setError('Camera permission denied or unavailable. Enter barcode manually below.');
      }
    }

    initCameras();
    return () => {
      active = false;
      stopScanner();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !selectedDeviceId) return;
    let active = true;
    const reader = new BrowserMultiFormatReader();

    async function start() {
      stopScanner();
      try {
        const controls = await reader.decodeFromVideoDevice(
          selectedDeviceId,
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
        if (active) setError('Unable to start selected camera. Try switching camera or enter manually.');
      }
    }

    start();
    return () => {
      active = false;
      stopScanner();
    };
  }, [open, selectedDeviceId]);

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
    setSelectedDeviceId(next.deviceId);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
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
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
              {devices.length > 1 && (
                <button
                  onClick={switchCamera}
                  className="px-3 py-2 rounded-xl border border-[#DCE9EA] text-[#111827] hover:bg-[#DCE9EA] text-sm font-medium inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-4 h-4" /> Switch
                </button>
              )}
            </div>
          )}

          <div className="relative rounded-xl overflow-hidden bg-[#ECEFF2] border border-[#DCE9EA] aspect-video flex items-center justify-center">
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-[#E5E5E5]/80 shadow-[0_0_8px_rgba(229,229,229,0.7)]" />
          </div>

          {error && <p className="text-xs text-amber-700 bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5">{error}</p>}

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
