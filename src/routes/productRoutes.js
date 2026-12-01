
const express = require("express");

const router = express.Router();

const {
    getAllProducts
} = require("../models/productModel");


router.get("/", async (req, res) => {
    try {
        const products = await getAllProducts();

        res.json(
            products.map(product => ({
                id: product.id,
                name: product.product_name,
                image_url: product.image_url
            }))
        );

    } catch (err) {
        console.error("Product catalogue error:", err);

        res.status(500).json({
            message: "Unable to fetch product catalogue."
        });
    }
});


module.exports = router;
