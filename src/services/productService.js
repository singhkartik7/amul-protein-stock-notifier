
const crypto = require("crypto");
const { parse: parseCookie } = require("tough-cookie");
const { curlRequest, CurlHttpError } = require("../utils/curl");

const {
    getSessionCache,
    refreshSession,
    getStoreMapCache
} = require("./cacheService");

const STORE_ID = "62fa94df8c13af2e242eba16";
const SHOP_URL = "https://shop.amul.com";

const PAGE_SIZE = 32;
const MAX_CATALOGUE_PAGES = 100;


function calculateTid(sessionTid) {
    const timestamp = Date.now().toString();
    const random = Math.floor(Math.random() * 1000);

    const hash = crypto
        .createHash("sha256")
        .update(`${STORE_ID}:${timestamp}:${random}:${sessionTid}`)
        .digest("hex");

    return `${timestamp}:${random}:${hash}`;
}


async function applySetCookies(jar, setCookies, requestUrl) {
    if (!setCookies || !setCookies.length) return;

    const requestHost = new URL(requestUrl).hostname;

    for (const cookieString of setCookies) {
        const cookie = parseCookie(cookieString, { loose: true });

        if (!cookie || !cookie.key) continue;

        cookie.domain = requestHost;

        await jar.setCookie(cookie.toString(), requestUrl);
    }
}


async function setStorePreference(jar, sessionTid, alias) {
    const url =
        "https://shop.amul.com/entity/ms.settings/_/setPreferences";

    const cookie = await jar.getCookieString(SHOP_URL);

    const response = await curlRequest({
        url,
        method: "PUT",
        headers: {
            referer: "https://shop.amul.com/en/browse/protein",
            accept: "application/json",
            "content-type": "application/json",
            frontend: "1",
            tid: calculateTid(sessionTid),
            ...(cookie ? { cookie } : {})
        },
        body: {
            data: {
                store: alias
            }
        }
    });

    await applySetCookies(jar, response.setCookies, url);
}


function buildProductQuery(storeId, start) {
    const params = new URLSearchParams();

    const fields = [
        "name",
        "brand",
        "categories",
        "collections",
        "alias",
        "sku",
        "price",
        "compare_price",
        "original_price",
        "images",
        "metafields",
        "discounts",
        "catalog_only",
        "is_catalog",
        "seller",
        "available",
        "inventory_quantity",
        "net_quantity",
        "num_reviews",
        "avg_rating",
        "inventory_low_stock_quantity",
        "inventory_allow_out_of_stock",
        "default_variant",
        "variants",
        "lp_seller_ids"
    ];

    for (const field of fields) {
        params.append(`fields[${field}]`, "1");
    }

    params.append("filters[0][field]", "categories");
    params.append("filters[0][value][0]", "protein");
    params.append("filters[0][operator]", "in");
    params.append("filters[0][original]", "1");

    params.append("facets", "true");
    params.append("facetgroup", "default_category_facet");

    params.append("limit", String(PAGE_SIZE));
    params.append("total", "1");
    params.append("start", String(start));
    params.append("v", "5");
    params.append("device_type", "other");
    params.append("substore", storeId);

    return params
        .toString()
        .replace(/%5B/g, "[")
        .replace(/%5D/g, "]");
}


async function fetchProductsPage(storeId, start, retryOnAuth = true) {
    const session = getSessionCache();

    try {
        const storeMap = getStoreMapCache();
        const alias = storeMap.get(storeId);

        if (!alias) {
            throw new Error(`Alias not found for store ${storeId}`);
        }

        await setStorePreference(
            session.jar,
            session.sessionTid,
            alias
        );

        const query = buildProductQuery(storeId, start);

        const url =
            `https://shop.amul.com/api/1/entity/ms.products?${query}`;

        const cookie = await session.jar.getCookieString(SHOP_URL);

        const response = await curlRequest({
            url,
            method: "GET",
            headers: {
                referer: "https://shop.amul.com/en/browse/protein",
                accept: "application/json",
                frontend: "1",
                tid: calculateTid(session.sessionTid),
                ...(cookie ? { cookie } : {})
            }
        });

        await applySetCookies(
            session.jar,
            response.setCookies,
            url
        );

        const result = JSON.parse(response.body);

        if (!Array.isArray(result.data)) {
            throw new Error(
                "Unexpected Amul API response: product data is missing."
            );
        }

        return result;

    } catch (err) {
        if (
            retryOnAuth &&
            err instanceof CurlHttpError &&
            err.status === 401
        ) {
            await refreshSession();

            return fetchProductsPage(
                storeId,
                start,
                false
            );
        }

        throw err;
    }
}


// Preserved for the existing stock checker.
async function getProducts(storeId) {
    const result = await fetchProductsPage(storeId, 0);

    return result.data;
}


// Converts Amul image paths into complete URLs.
function getProductImageUrl(imagePath, fileBaseUrl) {
    if (
        typeof imagePath !== "string" ||
        !imagePath.trim()
    ) {
        return null;
    }

    try {
        const path = imagePath.trim();

        // Already an absolute URL.
        if (/^https?:\/\//i.test(path)) {
            return path;
        }

        if (!fileBaseUrl) {
            return null;
        }

        const baseUrl = fileBaseUrl.endsWith("/")
            ? fileBaseUrl
            : `${fileBaseUrl}/`;

        // Paths beginning with s/ belong to the website root.
        if (
            path.startsWith("s/") ||
            path.startsWith("/s/")
        ) {
            const origin = new URL(baseUrl).origin;

            return new URL(
                path.replace(/^\/+/, ""),
                `${origin}/`
            ).href;
        }

        // Other paths are relative to fileBaseUrl.
        return new URL(path, baseUrl).href;

    } catch {
        return null;
    }
}


// Fetches the complete protein catalogue.
async function getProductCatalogue(storeId) {
    const productsById = new Map();

    let fileBaseUrl = null;
    let start = 0;

    for (
        let pageNumber = 0;
        pageNumber < MAX_CATALOGUE_PAGES;
        pageNumber++
    ) {
        const result = await fetchProductsPage(
            storeId,
            start
        );

        if (!fileBaseUrl && result.fileBaseUrl) {
            fileBaseUrl = result.fileBaseUrl;
        }

        const page = result.data;

        if (page.length === 0) {
            break;
        }

        if (pageNumber === 0) {
            console.log("\n========== AMUL IMAGE DEBUG ==========");
            console.log("fileBaseUrl:", fileBaseUrl);

            console.log(
                "First 3 products:",
                JSON.stringify(
                    page.slice(0, 3).map(product => ({
                        id: product._id,
                        name: product.name,
                        images: product.images
                    })),
                    null,
                    2
                )
            );

            console.log("======================================\n");
        }

        let newProductsFound = 0;

        for (const product of page) {
            if (!product || !product._id) continue;

            if (!productsById.has(product._id)) {
                newProductsFound++;
            }

            const firstImage = Array.isArray(product.images)
                ? product.images.find(
                    item =>
                        item &&
                        typeof item.image === "string" &&
                        item.image.trim()
                )
                : null;

            const imageUrl = getProductImageUrl(
                firstImage?.image,
                result.fileBaseUrl || fileBaseUrl
            );

            productsById.set(product._id, {
                id: product._id,
                name: product.name || "Unnamed Product",
                imageUrl
            });
        }

        if (page.length < PAGE_SIZE) {
            break;
        }

        if (newProductsFound === 0) {
            console.warn(
                `Catalogue pagination stopped: no new products at start=${start}.`
            );
            break;
        }

        start += PAGE_SIZE;
    }

    if (productsById.size === 0) {
        throw new Error(
            "Amul catalogue sync returned no products."
        );
    }

    const catalogue = Array.from(productsById.values());

    console.log("\nCatalogue image extraction:");
    console.log(`Products: ${catalogue.length}`);
    console.log(
        `Images found: ${catalogue.filter(p => p.imageUrl).length}`
    );
    console.log(
        `Images missing: ${catalogue.filter(p => !p.imageUrl).length}`
    );

    return catalogue;
}


module.exports = {
    getProducts,
    getProductCatalogue
};
