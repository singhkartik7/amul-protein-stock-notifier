
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors());
app.use(express.json());

const authRoutes = require("./routes/authRoutes");
const preferencesRoutes = require("./routes/preferencesRoutes");
const productRoutes = require("./routes/productRoutes");
const telegramRoutes = require("./routes/telegramRoutes");

const { startStockChecker } = require("./index");

const {
    initializeCache
} = require("./services/cacheService");

const {
    syncProducts
} = require("./admin/syncProducts");

require("./telegramListener");

app.use("/auth", authRoutes);
app.use("/preferences", preferencesRoutes);
app.use("/products", productRoutes);
app.use("/telegram", telegramRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "Amul Stock Notifier Backend API",
        status: "Running",
        health: "/health"
    });
});

app.get("/health", (req, res) => {
    res.status(200).json({
        status: "OK",
        message: "Amul Stock Backend is running",
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
});

const PORT = process.env.PORT || 3001;

(async () => {
    await initializeCache();

    console.log("✅ Cache initialized");

    app.listen(PORT, async () => {
        console.log(`Server running on ${PORT}`);

        // Temporary startup catalogue sync for image testing.
        if (process.env.ENABLE_CATALOGUE_SYNC_ON_STARTUP === "true") {
            console.log("\n🚀 Starting automatic catalogue sync...\n");

            try {
                const result = await syncProducts();

                console.log(
                    "✅ Startup catalogue sync successful:",
                    result
                );
            } catch (err) {
                console.error(
                    "❌ Startup catalogue sync failed:",
                    err.message
                );
            }
        } else {
            console.log("⏸️ Startup catalogue sync disabled");
        }

        if (process.env.ENABLE_STOCK_CHECKER === "true") {
            console.log("🚀 Starting stock checker...");
            startStockChecker();
        } else {
            console.log("⏸️ Stock checker disabled");
        }
    });
})();
