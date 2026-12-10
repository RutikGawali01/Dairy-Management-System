import { Router } from "express";
import authMiddleware from "../../../middleware/auth.middleware.js";
import {
  dismissFailedNotificationHandler,
  listFailedNotificationsHandler,
  retryFailedNotificationHandler,
} from "../controllers/notification-dlq.controller.js";
import {
  getCustomerNotificationPreferenceHandler,
  getDairyNotificationSettingsHandler,
  updateDairyNotificationSettingsHandler,
  upsertCustomerNotificationPreferenceHandler,
} from "../controllers/notification-settings.controller.js";

const router = Router();

router.use(authMiddleware);

router.get("/settings", getDairyNotificationSettingsHandler);
router.put("/settings", updateDairyNotificationSettingsHandler);
router.get(
  "/customers/:customerId/preference",
  getCustomerNotificationPreferenceHandler
);
router.put(
  "/customers/:customerId/preference",
  upsertCustomerNotificationPreferenceHandler
);

router.get("/failures", listFailedNotificationsHandler);
router.post("/failures/:notificationId/retry", retryFailedNotificationHandler);
router.post("/failures/:notificationId/dismiss", dismissFailedNotificationHandler);

export default router;

