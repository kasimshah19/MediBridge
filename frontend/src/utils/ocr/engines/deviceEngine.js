import { runOnDeviceOcr, runMultiPhotoOnDeviceOcr } from '../tesseractEngine';

/**
 * Default free on-device OCR engine using Tesseract.js inside a browser Web Worker.
 * Photos remain strictly local on the donor's device.
 */
const deviceEngine = {
  id: 'device',
  label: 'On-device reader (Tesseract.js)',
  requiresConsent: false,
  isAvailable: () => true,
  run: (image, options) => runOnDeviceOcr(image, options),
  runMultiPhoto: (items, options) => runMultiPhotoOnDeviceOcr(items, options),
};

export default deviceEngine;
