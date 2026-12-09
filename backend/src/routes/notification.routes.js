import { Router } from 'express';
import {
  getNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearReadNotifications,
} from '../controllers/notification.controller.js';
import { protect } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { notificationsQuerySchema } from '../validators/listQuery.validator.js';

const router = Router();

router.use(protect);

router.get('/', validate(notificationsQuerySchema, 'query'), getNotifications);
router.patch('/read-all', markAllAsRead);
router.delete('/', clearReadNotifications);
router.patch('/:id/read', markAsRead);
router.delete('/:id', deleteNotification);

export default router;
