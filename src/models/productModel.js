
const pool = require("../database/db");


async function saveProduct(
    id,
    productName,
    imageUrl = null
) {
    // Backward compatibility:
    // The old syncProducts.js passes price and SKU.
    // Ignore those values until that file is updated.
    if (typeof imageUrl !== "string") {
        imageUrl = null;
    }

    await pool.query(
        `INSERT INTO products (
            id,
            product_name,
            image_url,
            is_active,
            last_synced_at
        )
        VALUES ($1, $2, $3, TRUE, CURRENT_TIMESTAMP)

        ON CONFLICT (id)
        DO UPDATE SET
            product_name = EXCLUDED.product_name,
            image_url = COALESCE(
                EXCLUDED.image_url,
                products.image_url
            ),
            is_active = TRUE,
            last_synced_at = CURRENT_TIMESTAMP`,
        [
            id,
            productName,
            imageUrl
        ]
    );
}


async function getAllProducts() {
    const result = await pool.query(
        `SELECT
            id,
            product_name,
            image_url
         FROM products
         WHERE is_active = TRUE
         ORDER BY product_name`
    );

    return result.rows;
}


module.exports = {
    saveProduct,
    getAllProducts
};
