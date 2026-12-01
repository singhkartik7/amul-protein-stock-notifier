
const {
    saveUserNotifiedStock
} = require("./models/userNotificationModel");

const {
    getBuyableStock
} = require("./utils/stock");


async function shouldNotify(
    product,
    stockMap,
    userNotifiedMap,
    sendNotification,
    userId,
    chatId,
    pincode,
    storeId
) {
    const key = `${storeId}|${product._id}`;

    const userKey = `${userId}|${product._id}|${storeId}`;

    const currentStock = getBuyableStock(product);

    const previousStock = stockMap.has(key)
        ? stockMap.get(key)
        : 0;

    const previousUserStock = userNotifiedMap.has(userKey)
        ? userNotifiedMap.get(userKey)
        : 0;


    // Product is available and its stock differs from
    // the last stock level successfully notified to this user.
    if (
        currentStock > 0 &&
        currentStock !== previousUserStock
    ) {
        const delivered = await sendNotification(
            chatId,
            product,
            pincode
        );

        // Do not mark the alert as sent if Telegram failed.
        if (delivered !== true) {
            stockMap.set(key, currentStock);
            return;
        }

        // Update memory only after successful delivery.
        userNotifiedMap.set(
            userKey,
            currentStock
        );

        // Persist the successfully notified stock level.
        await saveUserNotifiedStock(
            userId,
            product._id,
            storeId,
            currentStock
        );
    }


    // Reset the user's notification state when stock
    // becomes unavailable. This allows a future restock
    // to trigger another notification.
    else if (
        currentStock === 0 &&
        previousUserStock !== 0
    ) {
        userNotifiedMap.set(
            userKey,
            0
        );

        await saveUserNotifiedStock(
            userId,
            product._id,
            storeId,
            0
        );
    }


    stockMap.set(
        key,
        currentStock
    );
}


module.exports = {
    shouldNotify
};
