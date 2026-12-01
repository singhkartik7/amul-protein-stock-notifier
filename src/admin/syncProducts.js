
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
        // Resolve the admin pincode to its current Amul store.
        const store = await lookupStoreIdByPincode(
            ADMIN_PINCODE
        );

        if (!store || !store.storeId) {
            throw new Error(
                "Could not resolve the Amul store for the admin pincode."
            );
        }

        console.log(
            `Store resolved successfully: ${store.storeId}`
        );

        // Fetch the complete catalogue, including pagination.
        const products = await getProductCatalogue(
            store.storeId
        );

        if (!Array.isArray(products) || products.length === 0) {
            throw new Error(
                "Catalogue is empty. Existing products were not modified."
            );
        }

        console.log(
            `\nReceived ${products.length} products from Amul.\n`
        );

        const syncedIds = [];

        let count = 0;

        // Insert new products and update existing products.
        for (const product of products) {
            if (!product.id || !product.name) {
                console.warn(
                    "Skipping product with missing ID or name."
                );

                continue;
            }

            await saveProduct(
                product.id,
                product.name,
                product.imageUrl
            );

            syncedIds.push(product.id);

            count++;

            console.log(
                `✔ ${product.name}`
            );
        }

        if (syncedIds.length === 0) {
            throw new Error(
                "No valid products were synced. Existing catalogue was left unchanged."
            );
        }

        // Products missing from the latest catalogue are marked
        // inactive instead of being deleted.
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

        console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
       CATALOGUE SYNC COMPLETE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Products synced   : ${count}
Products inactive : ${inactiveResult.rowCount}
Store ID          : ${store.storeId}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

        return {
            synced: count,
            deactivated: inactiveResult.rowCount
        };

    } catch (err) {
        console.error(
            "\nCatalogue sync failed:",
            err.message
        );

        throw err;
    }
}


// Run directly:
// node src/admin/syncProducts.js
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
