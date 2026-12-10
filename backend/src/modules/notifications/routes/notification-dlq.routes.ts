import { Router } from "express";
import authMiddleware from "../../../middleware/auth.middleware.js";
import {
  dismissFailedNotificationHandler,
  listFailedNotificationsHandler,
  retryFailedNotificationHandler,
} from "../controllers/notification-dlq.controller.js";

const router = Router();

router.use(authMiddleware);

router.get("/failures", listFailedNotificationsHandler);
router.post("/failures/:notificationId/retry", retryFailedNotificationHandler);
router.post("/failures/:notificationId/dismiss", dismissFailedNotificationHandler);

export default router;

