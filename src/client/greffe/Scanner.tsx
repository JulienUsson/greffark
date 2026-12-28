import { useEffect, useRef, useState } from 'react';

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

const detectorClass = () => (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;

export const scannerAvailable = () => Boolean(detectorClass() && navigator.mediaDevices?.getUserMedia);

export function Scanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let done = false;
    const Detector = detectorClass()!;
    const detector = new Detector({ formats: ['qr_code'] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (s) => {
        stream = s;
        if (!video.current || done) return;
        video.current.srcObject = s;
        await video.current.play();
        const tick = async () => {
          if (done || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            if (codes[0]) {
              done = true;
              onResult(codes[0].rawValue);
              return;
            }
          } catch {
            return;
          }
          timer = window.setTimeout(tick, 250);
        };
        void tick();
      })
      .catch(() => setError("Impossible d'accéder à la caméra : autorisez-la dans le navigateur, ou scannez le QR code avec l'appareil photo du téléphone."));
    return () => {
      done = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="scanner" role="dialog" aria-label="Scanner un QR code">
      {error ? <div className="alert error">{error}</div> : <video ref={video} playsInline muted />}
      <button className="secondary" onClick={onClose}>
        Fermer
      </button>
    </div>
  );
}
