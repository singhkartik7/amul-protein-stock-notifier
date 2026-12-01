
const express = require("express");

const router = express.Router();
const auth = require("../middleware/auth");

const {
    findUserByEmail
} = require("../models/userModel");

const {
    savePreference,
    getPreferenceByUserId,
    updateNotificationsEnabled,
    stopNotifications
} = require("../models/preferenceModel");

const {
    addTrackedProducts,
    deleteTrackedProducts,
    getTrackedProducts
} = require("../models/trackedProductModel");


async function getAuthenticatedUser(req, res) {
    const user = await findUserByEmail(req.user.email);

    if (!user) {
        res.status(404).json({
            message: "User not found"
        });

        return null;
    }

    return user;
}


// ========================================
// Save Preferences
// ========================================

router.post("/", auth, async (req, res) => {
    try {
        const { pincode, selectedProducts } = req.body;

        if (!pincode || !Array.isArray(selectedProducts)) {
            return res.status(400).json({
                message: "Pincode and selected products are required."
            });
        }

        const user = await getAuthenticatedUser(req, res);

        if (!user) return;

        const existing = await getPreferenceByUserId(user.id);

        const chatId = existing ? existing.chat_id : null;

        const preference = await savePreference(
            user.id,
            pincode,
            chatId
        );

        await deleteTrackedProducts(preference.id);

        await addTrackedProducts(
            preference.id,
            selectedProducts
        );

        res.json({
            message: "Preferences saved successfully."
        });

    } catch (err) {
        console.error("Save preferences error:", err);

        res.status(err.status || 500).json({
            message: err.status ? err.message : "Server Error"
        });
    }
});


// ========================================
// Get Preferences
// ========================================

router.get("/", auth, async (req, res) => {
    try {
        const user = await getAuthenticatedUser(req, res);

        if (!user) return;

        const preference = await getPreferenceByUserId(user.id);

        if (!preference) {
            return res.json(null);
        }

        const products = await getTrackedProducts(preference.id);

        res.json({
            email: user.email,
            pincode: preference.pincode,
            products,
            chatId: preference.chat_id,

            // New V2 notification status
            notificationsEnabled: preference.notifications_enabled,

            // Temporary compatibility with the old frontend
            notifyUntil: preference.notify_until
        });

    } catch (err) {
        console.error("Get preferences error:", err);

        res.status(500).json({
            message: "Server Error"
        });
    }
});


// ========================================
// Reset Preferences
// ========================================

router.post("/reset", auth, async (req, res) => {
    try {
        const user = await getAuthenticatedUser(req, res);

        if (!user) return;

        const preference = await getPreferenceByUserId(user.id);

        if (!preference) {
            return res.status(404).json({
                message: "Preference not found"
            });
        }

        await savePreference(
            user.id,
            "",
            preference.chat_id
        );

        await deleteTrackedProducts(preference.id);

        await stopNotifications(user.id);

        res.json({
            message: "Preferences reset successfully."
        });

    } catch (err) {
        console.error("Reset preferences error:", err);

        res.status(500).json({
            message: "Server Error"
        });
    }
});


// ========================================
// Notification Toggle
// ========================================

async function changeNotificationStatus(req, res, enabled) {
    try {
        const user = await getAuthenticatedUser(req, res);

        if (!user) return;

        const preference = await getPreferenceByUserId(user.id);

        if (!preference || !preference.pincode) {
            return res.status(400).json({
                message: "Please save your preferences first."
            });
        }

        if (enabled) {
            if (!preference.chat_id) {
                return res.status(400).json({
                    message: "Please connect your Telegram account first."
                });
            }

            const products = await getTrackedProducts(preference.id);

            if (!products || products.length === 0) {
                return res.status(400).json({
                    message: "Please select at least one product first."
                });
            }
        }

        await updateNotificationsEnabled(user.id, enabled);

        res.json({
            message: enabled
                ? "Notifications enabled successfully."
                : "Notifications disabled successfully.",

            notificationsEnabled: enabled
        });

    } catch (err) {
        console.error("Notification status update error:", err);

        res.status(500).json({
            message: "Server Error"
        });
    }
}


// New endpoint: accepts { "enabled": true } or { "enabled": false }
router.post("/notifications/toggle", auth, async (req, res) => {
    const { enabled } = req.body;

    if (typeof enabled !== "boolean") {
        return res.status(400).json({
            message: "The enabled field must be true or false."
        });
    }

    return changeNotificationStatus(req, res, enabled);
});


// Compatibility endpoint for the existing frontend.
// The days value is no longer used.
router.post("/notifications/start", auth, async (req, res) => {
    return changeNotificationStatus(req, res, true);
});


// Compatibility endpoint for the existing frontend.
router.post("/notifications/stop", auth, async (req, res) => {
    return changeNotificationStatus(req, res, false);
});


module.exports = router;
