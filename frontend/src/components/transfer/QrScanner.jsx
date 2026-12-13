import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Html5Qrcode } from 'html5-qrcode';
import Button from '../ui/Button';
import { Camera, Image as ImageIcon, AlertCircle, RefreshCw } from 'lucide-react';

export const QrScanner = ({
  onScanSuccess,
  onScanFailure,
  fps = 10,
  qrbox = 250,
  aspectRatio = 1.0,
  className = '',
  disabled = false,
  resetTrigger = 0,
}) => {
  const { t } = useTranslation('common');
  const tRef = useRef(t);
  tRef.current = t;
  const [scannerStarted, setScannerStarted] = useState(false);
  const [scanLocked, setScanLocked] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [hasCamera, setHasCamera] = useState(true);
  const [cameraRestartNonce, setCameraRestartNonce] = useState(0);
  const scannerRef = useRef(null);
  const decodeLockedRef = useRef(false);
  const onScanSuccessRef = useRef(onScanSuccess);
  const onScanFailureRef = useRef(onScanFailure);
  const elementId = useRef(`qr-reader-${Math.random().toString(36).substring(7)}`).current;
  const fileInputRef = useRef(null);

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
  }, [onScanSuccess]);

  useEffect(() => {
    onScanFailureRef.current = onScanFailure;
  }, [onScanFailure]);

  useEffect(() => {
    decodeLockedRef.current = false;
    setScanLocked(false);
  }, [resetTrigger]);

  useEffect(() => {
    let cancelled = false;
    decodeLockedRef.current = false;
    setScanLocked(false);

    try {
      const html5QrCode = new Html5Qrcode(elementId);
      scannerRef.current = html5QrCode;

      if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
        setHasCamera(false);
        setErrorMessage(tRef.current('transferReceive.qrScanner.cameraUnavailable'));
        return undefined;
      }

      Promise.resolve(Html5Qrcode.getCameras())
        .then((cameras) => {
          if (cancelled) return;
          if (!cameras || cameras.length === 0) {
            setHasCamera(false);
            setErrorMessage(tRef.current('transferReceive.qrScanner.noCameraFound'));
            return;
          }

          const cameraId = cameras[cameras.length - 1].id; // Prefer back camera
          html5QrCode
            .start(
              cameraId,
              { fps, qrbox, aspectRatio },
              (decodedText, decodedResult) => {
                if (decodeLockedRef.current || disabled) return;
                decodeLockedRef.current = true;
                setScanLocked(true);

                // Stop camera stream right away so repeated video frames cannot fire multiple lookups
                if (html5QrCode.isScanning) {
                  Promise.resolve(html5QrCode.stop()).catch(() => {});
                }

                if (onScanSuccessRef.current) {
                  onScanSuccessRef.current(decodedText, decodedResult);
                }
              },
              (error) => {
                if (onScanFailureRef.current) {
                  onScanFailureRef.current(error);
                }
              }
            )
            .then(() => {
              if (!cancelled) {
                setScannerStarted(true);
                setErrorMessage(null);
              }
            })
            .catch((err) => {
              console.warn('Unable to start camera:', err);
              if (!cancelled) {
                setScannerStarted(false);
                setErrorMessage(tRef.current('transferReceive.qrScanner.cameraDenied'));
              }
            });
        })
        .catch((err) => {
          console.warn('Camera enumeration error:', err);
          if (!cancelled) {
            setHasCamera(false);
            setErrorMessage(tRef.current('transferReceive.qrScanner.permissionDenied'));
          }
        });
    } catch (syncErr) {
      console.warn('QR Scanner initialization error:', syncErr);
      setHasCamera(false);
      setErrorMessage(tRef.current('transferReceive.qrScanner.initError'));
    }

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        if (scannerRef.current.isScanning) {
          scannerRef.current
            .stop()
            .then(() => scannerRef.current.clear())
            .catch(() => {});
        } else {
          try {
            scannerRef.current.clear();
          } catch {
            // Ignore cleanup errors when scanner already stopped
          }
        }
      }
    };
  }, [elementId, fps, qrbox, aspectRatio, cameraRestartNonce, disabled]);

  const handleScanAgain = () => {
    decodeLockedRef.current = false;
    setScanLocked(false);
    setErrorMessage(null);
    if (hasCamera) {
      setCameraRestartNonce((n) => n + 1);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !scannerRef.current || decodeLockedRef.current || disabled) return;

    try {
      setErrorMessage(null);
      const decoded = await scannerRef.current.scanFile(file, true);
      if (decoded && onScanSuccessRef.current) {
        decodeLockedRef.current = true;
        setScanLocked(true);
        onScanSuccessRef.current(decoded);
      }
    } catch {
      setErrorMessage(t('transferReceive.qrScanner.noValidQr'));
    } finally {
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  return (
    <div className={`flex flex-col items-center w-full max-w-sm mx-auto ${className}`}>
      {/* Scanner Viewport */}
      <div className="w-full bg-slate-900 rounded-2xl overflow-hidden relative border-2 border-slate-700 shadow-inner min-h-[260px] flex items-center justify-center">
        <div id={elementId} className="w-full h-full" />

        {!scannerStarted && !errorMessage && !scanLocked && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-4">
            <Camera className="w-10 h-10 text-teal-400 mb-2" />
            <p className="text-xs font-medium">{t('transferReceive.qrScanner.requestingCamera')}</p>
          </div>
        )}

        {scanLocked && !errorMessage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-900/90 text-slate-200">
            <Camera className="w-8 h-8 text-teal-400 mb-2" />
            <p className="text-xs font-medium mb-3">{t('transferReceive.qrScanner.qrDetectedVerifying')}</p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={handleScanAgain}
              className="text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
              {t('transferReceive.qrScanner.scanAnotherQr')}
            </Button>
          </div>
        )}

        {errorMessage && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-900/95 text-slate-300">
            <AlertCircle className="w-8 h-8 text-amber-400 mb-2" />
            <p className="text-xs mb-3">{errorMessage}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs"
            >
              <ImageIcon className="w-3.5 h-3.5 mr-1.5" />
              {t('transferReceive.qrScanner.uploadInstead')}
            </Button>
          </div>
        )}
      </div>

      {/* Alternative File Upload & Scan Again */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <input
          type="file"
          ref={fileInputRef}
          accept="image/*"
          className="hidden"
          onChange={handleFileUpload}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          className="text-xs text-slate-600 hover:text-slate-900"
        >
          <ImageIcon className="w-3.5 h-3.5 mr-1.5" />
          {t('transferReceive.qrScanner.uploadFromGallery')}
        </Button>
        {scanLocked && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleScanAgain}
            className="text-xs text-teal-700 hover:text-teal-900"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            {t('transferReceive.qrScanner.scanAgain')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default QrScanner;
