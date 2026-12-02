
require("dotenv").config();

const {
    lookupStoreIdByPincode
} = require("../services/pincodeLookupService");

const {
    getProductCatalogue
} = require("../services/productService");

const {
    saveProduct
} = require("../models/productModel");

const pool = require("../database/db");

const ADMIN_PINCODE = "302017";

async function syncProducts() {
    console.log("\nStarting Amul product catalogue sync...\n");

    try {
        const store = await lookupStoreIdByPincode(ADMIN_PINCODE);

        if (!store || !store.storeId) {
            throw new Error(
                "Could not resolve the Amul store for the admin pincode."
            );
        }

        console.log(`Store resolved: ${store.storeId}`);

        const products = await getProductCatalogue(store.storeId);

        if (!Array.isArray(products) || products.length === 0) {
            throw new Error(
                "Catalogue is empty. Existing products were not modified."
            );
        }

        const validProducts = products.filter(
            product => product.id && product.name
        );

        if (validProducts.length === 0) {
            throw new Error(
                "No valid products received. Existing catalogue was not modified."
            );
        }

        const productsWithImages = validProducts.filter(product => {
            if (typeof product.imageUrl !== "string") return false;

            try {
                const url = new URL(product.imageUrl);
                return url.protocol === "https:" || url.protocol === "http:";
            } catch {
                return false;
            }
        });

        const productsWithoutImages =
            validProducts.length - productsWithImages.length;

        console.log("\nAmul catalogue results:");
        console.log(`Products received: ${products.length}`);
        console.log(`Valid products: ${validProducts.length}`);
        console.log(`Products with images: ${productsWithImages.length}`);
        console.log(`Products without images: ${productsWithoutImages}`);

        const syncedIds = [];

        for (const product of validProducts) {
            await saveProduct(
                product.id,
                product.name,
                product.imageUrl || null
            );

            syncedIds.push(product.id);

            console.log(
                `${product.imageUrl ? "🖼️" : "⚠️"} ${product.name}`
            );
        }

        const placeholders = syncedIds
            .map((_, index) => `$${index + 1}`)
            .join(", ");

        const inactiveResult = await pool.query(
            `UPDATE products
             SET is_active = FALSE
             WHERE is_active = TRUE
               AND id NOT IN (${placeholders})`,
            syncedIds
        );

        // Verify the image URLs actually saved in PostgreSQL.
        const savedResult = await pool.query(
            `SELECT
                COUNT(*)::int AS total,
                COUNT(image_url)::int AS with_images
             FROM products
             WHERE id = ANY($1::text[])
               AND is_active = TRUE`,
            [syncedIds]
        );

        const saved = savedResult.rows[0];

        const result = {
            received: products.length,
            synced: syncedIds.length,
            imagesReceived: productsWithImages.length,
            imagesSaved: saved.with_images,
            imagesMissing: productsWithoutImages,
            deactivated: inactiveResult.rowCount,
            storeId: store.storeId,
            syncedAt: new Date().toISOString()
        };

        console.log(`
========================================
       CATALOGUE SYNC COMPLETE
========================================
Products received : ${result.received}
Products synced   : ${result.synced}
Images received   : ${result.imagesReceived}
Images saved      : ${result.imagesSaved}
Images missing    : ${result.imagesMissing}
Products inactive : ${result.deactivated}
Store ID          : ${result.storeId}
========================================
`);

        return result;

    } catch (err) {
        console.error("\nCatalogue sync failed:", err.message);
        throw err;
    }
}

if (require.main === module) {
    syncProducts()
        .then(() => {
            process.exitCode = 0;
        })
        .catch(() => {
            process.exitCode = 1;
        });
}

module.exports = {
    syncProducts
};
