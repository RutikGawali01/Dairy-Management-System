import { Router } from "express";

import authRoutes from "../modules/auth/auth.routes.js";
import adminRoutes from "../modules/Admin/admin.routes.js";
import customerRoutes from "../modules/customer/customer.route.js";
import milkEntryRoutes from "../modules/milkEntry/milkEntry.route.js";
import foodDealerRoutes from "../modules/foodDealers/foodDealer.routes.js";
import foodPurchaseRoutes from "../modules/foodPurchases/foodPurchase.routes.js";
import foodSaleRoutes from "../modules/foodSales/foodSale.routes.js";
import advanceRoutes from "../modules/Advance/advance.routes.js";
import billingRoutes from "../modules/billing/routes/billing.routes.js";
import rateChartRoutes from "../modules/rateChart/chart.routes.js";
import notificationDlqRoutes from "../modules/notifications/routes/notification-dlq.routes.js";

const router = Router();

/**
 * =====================================================
 * AUTH ROUTES
 * =====================================================
 */

router.use(
    "/auth",
    authRoutes
);

router.use(
    "/admin",
    adminRoutes
);
router.use(
    "/customer",
    customerRoutes
);
router.use(
    "/milk",
    milkEntryRoutes
);

router.use( 
    "/food-dealers",

    foodDealerRoutes
);

router.use(
    "/food-purchases",

    foodPurchaseRoutes
);

router.use(
    "/food-sales",

    foodSaleRoutes
);

router.use(
    "/advance",
    advanceRoutes
);

router.use(
    "/billing",
    billingRoutes
);

router.use(
    "/rate-charts",
    rateChartRoutes
);

router.use(
    "/notifications",
    notificationDlqRoutes
);

export default router;