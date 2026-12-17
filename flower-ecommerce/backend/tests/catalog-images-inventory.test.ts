import crypto from "node:crypto";
import request from "supertest";
import { prisma } from "../src/database/prisma";
import {
  setCloudinaryTransport,
  signCloudinaryParameters,
  type CloudinaryTransport,
} from "../src/modules/product-images/cloudinary.service";
import { inventoryService } from "../src/modules/inventory/inventory.service";
import {
  app,
  cleanupTestUsers,
  createTestAdmin,
  registerTestCustomer,
} from "./helpers";

// Minimal valid image magic-byte buffers for tests
const VALID_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(64, 0xab),
]);

const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
  Buffer.alloc(64, 0xcd),
]);

const VALID_WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.alloc(32, 0xef),
]);

describe("Phase 4 – Catalog, Cloudinary Images & Transactional Inventory", () => {
  let adminToken = "";
  let adminId = "";
  let customerToken = "";

  const createdProductIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const destroyedPublicIds: string[] = [];

  const mockTransport: CloudinaryTransport = {
    getCredentials() {
      return {
        cloudName: "mock-bloom-cloud",
        apiKey: "mock-api-key-12345",
        apiSecret: "mock-super-secret-never-expose",
      };
    },
    async uploadBuffer({ buffer, mimeType, folder, publicId }) {
      const id = publicId
        ? `${folder}/${publicId}`
        : `${folder}/img_${crypto.randomUUID().slice(0, 8)}`;
      const format = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
      return {
        secureUrl: `https://res.cloudinary.com/mock-bloom-cloud/image/upload/v1/${id}.${format}`,
        publicId: id,
        format,
        bytes: buffer.length,
        width: 1200,
        height: 1200,
      };
    },
    async destroy(publicId: string) {
      destroyedPublicIds.push(publicId);
    },
  };

  beforeAll(async () => {
    setCloudinaryTransport(mockTransport);

    const admin = await createTestAdmin();
    adminId = admin.user.id;
    const adminLogin = await request(app)
      .post("/api/v1/auth/admin/login")
      .send({ email: admin.email, password: admin.password });
    adminToken = adminLogin.body.data.accessToken;

    const customer = await registerTestCustomer();
    customerToken = customer.accessToken;
  });

  afterAll(async () => {
    setCloudinaryTransport(null);

    if (createdProductIds.length > 0) {
      await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }

    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  function uid(prefix: string) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }

  describe("Customer vs Admin RBAC", () => {
    it("blocks unauthenticated and customer users from all admin catalog, image, and inventory mutations", async () => {
      const unauthRes = await request(app).post("/api/v1/admin/categories").send({ name: "X" });
      expect(unauthRes.status).toBe(401);

      const custCat = await request(app)
        .post("/api/v1/admin/categories")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ name: "Unauthorized Cat" });
      expect(custCat.status).toBe(403);

      const custProd = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ name: "Hack" });
      expect(custProd.status).toBe(403);

      const custSign = await request(app)
        .post("/api/v1/admin/images/sign")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ folder: "products" });
      expect(custSign.status).toBe(403);

      const custInv = await request(app)
        .get("/api/v1/admin/inventory")
        .set("Authorization", `Bearer ${customerToken}`);
      expect(custInv.status).toBe(403);
    });
  });

  describe("Category CRUD, Ordering & Safe Dependency Protection", () => {
    it("creates, updates, reorders, lists public categories, and prevents deleting a category with active products unless reassigned", async () => {
      const slugA = uid("test-cat-a");
      const slugB = uid("test-cat-b");

      const createA = await request(app)
        .post("/api/v1/admin/categories")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Luxury Test Peonies",
          slug: slugA,
          description: "Test category A",
          isActive: true,
          sortOrder: 50,
        });
      expect(createA.status).toBe(201);
      const catAId = createA.body.data.category.id as string;
      createdCategoryIds.push(catAId);

      // Duplicate slug rejected
      const dupSlug = await request(app)
        .post("/api/v1/admin/categories")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Another", slug: slugA });
      expect(dupSlug.status).toBe(409);
      expect(dupSlug.body.error.code).toBe("CATEGORY_SLUG_TAKEN");

      const createB = await request(app)
        .post("/api/v1/admin/categories")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Luxury Test Ranunculus",
          slug: slugB,
          isActive: true,
          sortOrder: 60,
        });
      expect(createB.status).toBe(201);
      const catBId = createB.body.data.category.id as string;
      createdCategoryIds.push(catBId);

      // Public get by slug succeeds while active
      const pubGet = await request(app).get(`/api/v1/categories/${slugA}`);
      expect(pubGet.status).toBe(200);
      expect(pubGet.body.data.category.name).toBe("Luxury Test Peonies");
      expect(pubGet.body.data.category.imagePublicId).toBeUndefined();

      // Reorder categories
      const reorderRes = await request(app)
        .patch("/api/v1/admin/categories/reorder")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          items: [
            { id: catAId, sortOrder: 90 },
            { id: catBId, sortOrder: 10 },
          ],
        });
      expect(reorderRes.status).toBe(200);

      // Create an active product in Category A
      const prodCreate = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Dependent Peony Bouquet",
          slug: uid("dep-peony"),
          categoryId: catAId,
          description: "Hand-tied fresh peonies for category dependency test.",
          status: "ACTIVE",
          variants: [
            {
              name: "Standard",
              sku: uid("SKU-DEP").toUpperCase(),
              price: 7500,
              initialStock: 10,
            },
          ],
        });
      expect(prodCreate.status).toBe(201);
      const prodId = prodCreate.body.data.product.id as string;
      createdProductIds.push(prodId);

      // Deleting Category A WITHOUT reassignment must fail with 409 CATEGORY_HAS_PRODUCTS
      const blockedDelete = await request(app)
        .delete(`/api/v1/admin/categories/${catAId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(blockedDelete.status).toBe(409);
      expect(blockedDelete.body.error.code).toBe("CATEGORY_HAS_PRODUCTS");

      // Deleting Category A WITH reassignToCategoryId=catBId moves product safely and soft-deletes catA
      const safeDelete = await request(app)
        .delete(`/api/v1/admin/categories/${catAId}?reassignToCategoryId=${catBId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(safeDelete.status).toBe(200);
      expect(safeDelete.body.data.reassignedProducts).toBe(1);

      // Soft-deleted Category A is now hidden from public API (404), while DB row still exists
      const pubAfterDelete = await request(app).get(`/api/v1/categories/${slugA}`);
      expect(pubAfterDelete.status).toBe(404);
      const dbCatA = await prisma.category.findUniqueOrThrow({ where: { id: catAId } });
      expect(dbCatA.deletedAt).not.toBeNull();
    });
  });

  describe("Product CRUD, Slug Uniqueness, Variant Pricing & Soft Deletion", () => {
    it("manages products, enforces slug/SKU uniqueness, recalculates basePrice across variants, and soft-deletes", async () => {
      const catSlug = uid("prod-test-cat");
      const catRes = await request(app)
        .post("/api/v1/admin/categories")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Bouquet Collection Test", slug: catSlug, isActive: true });
      const categoryId = catRes.body.data.category.id as string;
      createdCategoryIds.push(categoryId);

      const prodSlug = uid("royal-blush-bouquet");
      const prodSku = uid("PROD-RB").toUpperCase();
      const skuSmall = uid("RB-SM").toUpperCase();
      const skuMed = uid("RB-MD").toUpperCase();
      const skuPrem = uid("RB-PR").toUpperCase();

      const createRes = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Royal Blush Bouquet",
          slug: prodSlug,
          sku: prodSku,
          categoryId,
          shortDescription: "Pastel pink roses with eucalyptus.",
          description: "An opulent arrangement of pastel pink roses and fragrant eucalyptus.",
          seoTitle: "Royal Blush Bouquet | Bloom & Bliss Sri Lanka",
          seoDescription: "Order Royal Blush Bouquet with same-day delivery in Colombo.",
          status: "DRAFT",
          isFeatured: false,
          variants: [
            {
              name: "Medium (12 stems)",
              sku: skuMed,
              description: "12 long-stem blush roses",
              price: 8500,
              initialStock: 12,
            },
            {
              name: "Small (6 stems)",
              sku: skuSmall,
              description: "6 long-stem blush roses",
              price: 5200,
              initialStock: 15,
            },
          ],
        });

      expect(createRes.status).toBe(201);
      const created = createRes.body.data.product;
      createdProductIds.push(created.id);

      // basePrice automatically set to lowest active variant (5200)
      expect(created.basePrice).toBe(5200);
      expect(created.seoTitle).toBe("Royal Blush Bouquet | Bloom & Bliss Sri Lanka");
      expect(created.sku).toBe(prodSku);

      // Duplicate slug rejected
      const dupSlugRes = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Duplicate Slug Product",
          slug: prodSlug,
          categoryId,
          description: "Duplicate slug test.",
          variants: [{ name: "Small", sku: uid("DUP-V").toUpperCase(), price: 3000 }],
        });
      expect(dupSlugRes.status).toBe(409);
      expect(dupSlugRes.body.error.code).toBe("PRODUCT_SLUG_TAKEN");

      // DRAFT product must NOT be visible on public product detail
      const draftPublic = await request(app).get(`/api/v1/products/${prodSlug}`);
      expect(draftPublic.status).toBe(404);

      // Activate & feature product
      const activateRes = await request(app)
        .patch(`/api/v1/admin/products/${created.id}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "ACTIVE", isAvailable: true });
      expect(activateRes.status).toBe(200);

      const featureRes = await request(app)
        .patch(`/api/v1/admin/products/${created.id}/featured`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ isFeatured: true });
      expect(featureRes.status).toBe(200);
      expect(featureRes.body.data.product.isFeatured).toBe(true);

      // Add a Premium variant and update Small variant price -> basePrice updates automatically
      const addPrem = await request(app)
        .post(`/api/v1/admin/products/${created.id}/variants`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Premium (36 stems)",
          sku: skuPrem,
          description: "36 luxury stems in signature hatbox",
          price: 18500,
          initialStock: 5,
        });
      expect(addPrem.status).toBe(201);
      expect(addPrem.body.data.product.variants).toHaveLength(3);

      const smallVariant = created.variants.find((v: { sku: string }) => v.sku === skuSmall);
      const lowerPriceRes = await request(app)
        .patch(`/api/v1/admin/products/${created.id}/variants/${smallVariant.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ price: 4900 });
      expect(lowerPriceRes.status).toBe(200);
      expect(lowerPriceRes.body.data.product.basePrice).toBe(4900);

      // Public product detail now succeeds and strips internal inventory details
      const publicDetail = await request(app).get(`/api/v1/products/${prodSlug}`);
      expect(publicDetail.status).toBe(200);
      const pubProd = publicDetail.body.data.product;
      expect(pubProd.basePrice).toBe(4900);
      expect(pubProd.status).toBeUndefined();
      expect(pubProd.soldCount).toBeUndefined();
      expect(pubProd.variants[0].onHand).toBeUndefined();
      expect(pubProd.variants[0].reserved).toBeUndefined();
      expect(pubProd.variants[0].availableStock).toBe(15);

      // Soft-delete product -> disappears from public endpoints, preserved in DB
      const delRes = await request(app)
        .delete(`/api/v1/admin/products/${created.id}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);

      const afterDelPublic = await request(app).get(`/api/v1/products/${prodSlug}`);
      expect(afterDelPublic.status).toBe(404);

      const dbRow = await prisma.product.findUniqueOrThrow({ where: { id: created.id } });
      expect(dbRow.deletedAt).not.toBeNull();
      expect(dbRow.status).toBe("ARCHIVED");
    });
  });

  describe("Cloudinary Signed Params, Image Validation & Image Lifecycle", () => {
    let productId = "";

    beforeAll(async () => {
      const cat = await prisma.category.findFirstOrThrow({
        where: { isActive: true, deletedAt: null },
      });
      const res = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Image Lifecycle Bouquet",
          slug: uid("img-lifecycle"),
          categoryId: cat.id,
          description: "Testing Cloudinary image validation and ordering.",
          status: "ACTIVE",
          variants: [
            { name: "Standard", sku: uid("IMG-SKU").toUpperCase(), price: 6000, initialStock: 8 },
          ],
        });
      productId = res.body.data.product.id;
      createdProductIds.push(productId);
    });

    it("generates valid Cloudinary signed parameters without exposing apiSecret", async () => {
      const res = await request(app)
        .post("/api/v1/admin/images/sign")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ folder: "products" });

      expect(res.status).toBe(200);
      const { signed } = res.body.data;
      expect(signed.cloudName).toBe("mock-bloom-cloud");
      expect(signed.apiKey).toBe("mock-api-key-12345");
      expect((signed as Record<string, unknown>).apiSecret).toBeUndefined();

      const expectedSig = signCloudinaryParameters(
        {
          allowed_formats: "jpg,jpeg,png,webp",
          folder: signed.folder,
          timestamp: signed.timestamp,
        },
        "mock-super-secret-never-expose",
      );
      expect(signed.signature).toBe(expectedSig);
    });

    it("rejects disguised non-image bytes, MIME mismatches, unsupported formats, and oversized files", async () => {
      // 1. Unsupported MIME (image/svg+xml)
      const svgRes = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .attach("image", Buffer.from("<svg><script>alert(1)</script></svg>"), {
          filename: "xss.svg",
          contentType: "image/svg+xml",
        });
      expect(svgRes.status).toBe(400);
      expect(svgRes.body.error.code).toBe("INVALID_IMAGE_TYPE");

      // 2. Fake magic bytes (HTML/script disguised as image/jpeg)
      const fakeJpeg = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .attach("image", Buffer.from("<html>not really a jpeg image at all</html>"), {
          filename: "disguised.jpg",
          contentType: "image/jpeg",
        });
      expect(fakeJpeg.status).toBe(400);
      expect(fakeJpeg.body.error.code).toBe("INVALID_IMAGE_CONTENT");

      // 3. MIME mismatch (PNG magic bytes declared as image/webp)
      const mismatch = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .attach("image", VALID_PNG, {
          filename: "mismatch.webp",
          contentType: "image/webp",
        });
      expect(mismatch.status).toBe(400);
      expect(mismatch.body.error.code).toBe("IMAGE_MIME_MISMATCH");

      // 4. Oversized file (> 5MB)
      const huge = Buffer.concat([VALID_JPEG, Buffer.alloc(5 * 1024 * 1024 + 1024, 0x00)]);
      const hugeRes = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .attach("image", huge, {
          filename: "huge.jpg",
          contentType: "image/jpeg",
        });
      expect(hugeRes.status).toBe(400);
      expect(hugeRes.body.error.code).toBe("IMAGE_TOO_LARGE");
    });

    it("uploads JPEG/PNG/WebP images, manages primary flag, reorders sortOrder, and deletes from Cloudinary", async () => {
      const up1 = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .field("alt", "Front view")
        .attach("image", VALID_JPEG, { filename: "front.jpg", contentType: "image/jpeg" });
      expect(up1.status).toBe(201);
      const img1 = up1.body.data.image;
      expect(img1.isPrimary).toBe(true); // first image auto-becomes primary
      expect(img1.url).toContain("https://res.cloudinary.com/mock-bloom-cloud/");

      const up2 = await request(app)
        .post(`/api/v1/admin/products/${productId}/images/upload`)
        .set("Authorization", `Bearer ${adminToken}`)
        .field("alt", "Side detail")
        .attach("image", VALID_WEBP, { filename: "side.webp", contentType: "image/webp" });
      expect(up2.status).toBe(201);
      const img2 = up2.body.data.image;
      expect(img2.isPrimary).toBe(false);

      // Set img2 as primary -> img1 automatically unset
      const setPrim = await request(app)
        .patch(`/api/v1/admin/products/${productId}/images/${img2.id}/primary`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(setPrim.status).toBe(200);
      expect(setPrim.body.data.image.isPrimary).toBe(true);

      // Update alt metadata
      const updMeta = await request(app)
        .patch(`/api/v1/admin/products/${productId}/images/${img1.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ alt: "Updated front bouquet angle" });
      expect(updMeta.status).toBe(200);
      expect(updMeta.body.data.image.alt).toBe("Updated front bouquet angle");

      // Reorder images
      const reorder = await request(app)
        .patch(`/api/v1/admin/products/${productId}/images/reorder`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          items: [
            { id: img2.id, sortOrder: 0 },
            { id: img1.id, sortOrder: 1 },
          ],
        });
      expect(reorder.status).toBe(200);

      // Delete primary img2 -> promotes img1 back to primary and calls Cloudinary destroy
      const del = await request(app)
        .delete(`/api/v1/admin/products/${productId}/images/${img2.id}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(del.status).toBe(200);
      expect(destroyedPublicIds).toContain(img2.publicId);

      const remaining = await request(app)
        .get(`/api/v1/admin/products/${productId}/images`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(remaining.body.data.images).toHaveLength(1);
      expect(remaining.body.data.images[0].id).toBe(img1.id);
      expect(remaining.body.data.images[0].isPrimary).toBe(true);
    });
  });

  describe("Public Product Filtering, Search, Sorting & Pagination", () => {
    it("supports pagination, category slug filter, price range, featured filter, availability filter, and sorting", async () => {
      // Seed data has 32 active products across 10 categories (including 'Sunflower Joy' with stock 0)
      const page1 = await request(app).get("/api/v1/products?page=1&limit=5&sort=price_asc");
      expect(page1.status).toBe(200);
      expect(page1.body.data.products.length).toBe(5);
      expect(page1.body.meta.pagination.page).toBe(1);
      expect(page1.body.meta.pagination.limit).toBe(5);
      expect(page1.body.meta.pagination.total).toBeGreaterThanOrEqual(30);

      // Verify ascending price sort
      const prices = page1.body.data.products.map((p: { basePrice: number }) => p.basePrice);
      for (let i = 1; i < prices.length; i++) {
        expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1]);
      }

      // Filter by category slug "roses" & price range
      const rosesRes = await request(app).get(
        "/api/v1/products?category=roses&minPrice=4900&maxPrice=5600",
      );
      expect(rosesRes.status).toBe(200);
      expect(rosesRes.body.data.products.length).toBeGreaterThan(0);
      for (const p of rosesRes.body.data.products) {
        expect(p.category.slug).toBe("roses");
        expect(p.basePrice).toBeGreaterThanOrEqual(4900);
        expect(p.basePrice).toBeLessThanOrEqual(5600);
      }

      // Featured endpoint & featured query param
      const featuredEndpoint = await request(app).get("/api/v1/products/featured?limit=4");
      expect(featuredEndpoint.status).toBe(200);
      expect(featuredEndpoint.body.data.products.length).toBeGreaterThan(0);
      for (const p of featuredEndpoint.body.data.products) {
        expect(p.isFeatured).toBe(true);
      }

      // Availability filter: available=true excludes out-of-stock products (like 'sunflower-joy')
      const availTrue = await request(app).get(
        "/api/v1/products?category=sunflowers&available=true",
      );
      expect(availTrue.status).toBe(200);
      for (const p of availTrue.body.data.products) {
        expect(p.inStock).toBe(true);
        expect(p.slug).not.toBe("sunflower-joy");
      }
    });
  });

  describe("Transactional Inventory, Negative/Reserved Guards & Concurrency", () => {
    let variantId = "";

    beforeAll(async () => {
      const cat = await prisma.category.findFirstOrThrow({
        where: { isActive: true, deletedAt: null },
      });
      const res = await request(app)
        .post("/api/v1/admin/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          name: "Concurrency Test Orchids",
          slug: uid("concurrency-orchids"),
          categoryId: cat.id,
          description: "Testing atomic stock movements and oversell prevention.",
          status: "ACTIVE",
          variants: [
            {
              name: "Standard Spray",
              sku: uid("CONC-SKU").toUpperCase(),
              price: 9200,
              initialStock: 10,
              lowStockThreshold: 4,
            },
          ],
        });
      createdProductIds.push(res.body.data.product.id);
      variantId = res.body.data.product.variants[0].id;
    });

    it("records stock adjustments with full movement audit trail and blocks negative stock or dropping below reserved", async () => {
      // Adjust stock -7 (10 -> 3), triggering low-stock alert (threshold 4)
      const adjDown = await request(app)
        .post(`/api/v1/admin/inventory/${variantId}/adjust`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          adjustment: -7,
          type: "ADJUSTMENT",
          reason: "Damaged stems removed during morning quality check",
        });
      expect(adjDown.status).toBe(200);
      expect(adjDown.body.data.inventory.onHand).toBe(3);
      expect(adjDown.body.data.inventory.availableStock).toBe(3);
      expect(adjDown.body.data.inventory.isLowStock).toBe(true);

      const latestMove = adjDown.body.data.recentMovements[0];
      expect(latestMove.previousQuantity).toBe(10);
      expect(latestMove.newQuantity).toBe(3);
      expect(latestMove.adjustmentQuantity).toBe(-7);
      expect(latestMove.actorId).toBe(adminId);
      expect(latestMove.reason).toContain("Damaged stems");

      // Verify low-stock alert includes this variant
      const lowAlerts = await request(app)
        .get("/api/v1/admin/inventory/low-stock")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(lowAlerts.status).toBe(200);
      expect(
        lowAlerts.body.data.alerts.some((a: { variantId: string }) => a.variantId === variantId),
      ).toBe(true);

      // Attempt negative stock adjustment (3 - 5 = -2) -> blocked with 409 NEGATIVE_STOCK_NOT_ALLOWED
      const negRes = await request(app)
        .post(`/api/v1/admin/inventory/${variantId}/adjust`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
          adjustment: -5,
          type: "ADJUSTMENT",
          reason: "Attempt invalid over-deduction",
        });
      expect(negRes.status).toBe(409);
      expect(negRes.body.error.code).toBe("NEGATIVE_STOCK_NOT_ALLOWED");

      // Set stock to 6 and reserve 4 units
      const setSix = await request(app)
        .put(`/api/v1/admin/inventory/${variantId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ onHand: 6, reason: "Morning restock to 6 units" });
      expect(setSix.status).toBe(200);

      await prisma.$transaction((tx) =>
        inventoryService.reserveStockInTx(tx, {
          variantId,
          quantity: 4,
          reason: "Test pending order hold",
          actorId: adminId,
        }),
      );

      // Verify availableStock = 6 - 4 = 2
      const invAfterHold = await request(app)
        .get(`/api/v1/admin/inventory/${variantId}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(invAfterHold.body.data.inventory.onHand).toBe(6);
      expect(invAfterHold.body.data.inventory.reserved).toBe(4);
      expect(invAfterHold.body.data.inventory.availableStock).toBe(2);

      // Attempt setting onHand to 3 (< reserved 4) -> blocked with 409 STOCK_BELOW_RESERVED
      const belowReserved = await request(app)
        .put(`/api/v1/admin/inventory/${variantId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ onHand: 3, reason: "Should fail because 4 units are reserved" });
      expect(belowReserved.status).toBe(409);
      expect(belowReserved.body.error.code).toBe("STOCK_BELOW_RESERVED");
    });

    it("prevents overselling and lost updates under parallel concurrent inventory mutations", async () => {
      // Currently onHand = 6, reserved = 4, availableStock = 2.
      // First add 4 units via 4 concurrent +1 restock requests -> onHand must become exactly 10 (available = 6)
      const parallelAdjusts = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          request(app)
            .post(`/api/v1/admin/inventory/${variantId}/adjust`)
            .set("Authorization", `Bearer ${adminToken}`)
            .send({
              adjustment: 1,
              type: "RESTOCK",
              reason: `Parallel restock batch #${i + 1}`,
            }),
        ),
      );
      for (const r of parallelAdjusts) {
        expect(r.status).toBe(200);
      }

      const midInv = await prisma.inventory.findUniqueOrThrow({ where: { variantId } });
      expect(midInv.onHand).toBe(10);
      expect(midInv.reserved).toBe(4);
      // Available is now 6 units. Fire 8 concurrent reservation attempts for 2 units each (total demand = 16, available = 6).
      // Exactly 3 must succeed (reserving 6 -> total reserved = 10, available = 0) and 5 must fail!
      const reservationAttempts = await Promise.allSettled(
        Array.from({ length: 8 }, (_, i) =>
          prisma.$transaction((tx) =>
            inventoryService.reserveStockInTx(tx, {
              variantId,
              quantity: 2,
              reason: `Concurrent buyer #${i + 1}`,
            }),
          ),
        ),
      );

      const succeeded = reservationAttempts.filter((r) => r.status === "fulfilled");
      const rejected = reservationAttempts.filter((r) => r.status === "rejected");

      expect(succeeded).toHaveLength(3);
      expect(rejected).toHaveLength(5);

      const finalInv = await prisma.inventory.findUniqueOrThrow({ where: { variantId } });
      expect(finalInv.onHand).toBe(10);
      expect(finalInv.reserved).toBe(10);
      expect(finalInv.onHand - finalInv.reserved).toBe(0);
    });
  });
});
