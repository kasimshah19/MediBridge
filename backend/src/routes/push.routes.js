import { Router } from 'express';
import { z } from 'zod';
import protect from '../middleware/auth.middleware.js';
import validate from '../middleware/validate.middleware.js';
import { requireFeature } from '../middleware/featureFlag.middleware.js';
import {
  subscribePush,
  unsubscribePush,
  getPushDevices,
  deletePushDevice,
} from '../controllers/push.controller.js';
import { SUPPORTED_LANGUAGES } from '../config/constants.js';
import { isSafePublicPushEndpoint } from '../services/push.service.js';

const router = Router();

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z
      .string()
      .url('Valid push endpoint URL is required')
      .max(2048)
      .refine((val) => isSafePublicPushEndpoint(val), {
        message: 'Push endpoint must be a public HTTPS URL',
      }),
    keys: z.object({
      p256dh: z.string().min(10, 'p256dh key is required').max(512),
      auth: z.string().min(8, 'auth key is required').max(256),
    }),
  }),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
});

const unsubscribeSchema = z
  .object({
    endpoint: z.string().max(2048).optional(),
    endpointHash: z.string().max(128).optional(),
  })
  .optional()
  .default({});

const deviceIdParamsSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid device ID'),
});

router.use(protect, requireFeature('push'));

router.post('/subscribe', validate(subscribeSchema), subscribePush);
router.delete('/subscribe', validate(unsubscribeSchema), unsubscribePush);
router.get('/devices', getPushDevices);
router.delete('/devices/:id', validate(deviceIdParamsSchema, 'params'), deletePushDevice);

export default router;
