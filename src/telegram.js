
const TelegramBot = require("node-telegram-bot-api");

const {
    disableTelegram
} = require("./models/preferenceModel");


const bot = new TelegramBot(process.env.BOT_TOKEN);


function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}


function getSafeProductUrl(value) {
    try {
        const url = new URL(value);

        if (url.protocol !== "https:" && url.protocol !== "http:") {
            return null;
        }

        return escapeHtml(url.href);

    } catch {
        return null;
    }
}


async function sendNotification(chatId, product, pincode) {
    try {
        const parts = String(product.name || "").split(",");

        const productTitle = parts[0].trim();

        const productDetails = parts
            .slice(1)
            .join(",")
            .trim();

        const safeTitle = escapeHtml(productTitle);
        const safeDetails = escapeHtml(productDetails);
        const safePincode = escapeHtml(pincode);
        const safeQuantity = escapeHtml(product.inventory_quantity);

        const productUrl = getSafeProductUrl(product.url);

        const buyLink = productUrl
            ? `\n\n🛒 <a href="${productUrl}"><b>Buy Now</b></a>`
            : "";

        const message = `
🚨 <b>Stock Alert!</b>

📦 <b>${safeTitle}</b>
${safeDetails}

📍 Pincode - <b>${safePincode}</b>

📦 Available Quantity - <b>${safeQuantity}</b>
${buyLink}
`;

        await bot.sendMessage(
            chatId,
            message,
            {
                parse_mode: "HTML",
                disable_web_page_preview: true
            }
        );

        console.log(
            `✅ Sent → ${pincode} | ${productTitle} | Qty: ${product.inventory_quantity}`
        );

        return true;

    } catch (err) {
        const code = err.response?.body?.error_code;
        const now = new Date().toLocaleString("en-IN");

        if (code === 401) {
            console.error("❌ Invalid Telegram Bot Token");
            return false;
        }

        if (code === 403) {
            console.log(`
====================================
❌ [${now}]
Telegram Notification Failed
====================================

Chat ID : ${chatId}

Reason  : User blocked the bot (403)

Action  : Removing Chat ID...

====================================
`);

            try {
                await disableTelegram(chatId);

                console.log(
                    `🧹 Telegram chat ID ${chatId} removed successfully.`
                );

            } catch (dbErr) {
                console.error(
                    "❌ Telegram cleanup failed:",
                    dbErr.message
                );
            }

            return false;
        }

        console.error(`
====================================
❌ [${now}]
Telegram Error
====================================

Chat ID : ${chatId}

Code    : ${code || "Unknown"}

Reason  : ${err.response?.body?.description || err.message}

Product : ${product.name}

Pincode : ${pincode}

====================================
`);

        return false;
    }
}


module.exports = {
    sendNotification
};
