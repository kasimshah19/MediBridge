import api from './axios.js';

/**
 * Send a sanitized image to the optional server-side Gemini Vision reader.
 * Requires explicit donor consent (boolean true).
 */
export const scanMedicineWithGemini = async (file, consent) => {
  const formData = new FormData();
  formData.append('image', file);
  formData.append('consent', String(Boolean(consent)));

  const response = await api.post('/ocr/gemini', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export default {
  scanMedicineWithGemini,
};
