import { env } from "./env";
import { REFRESH_COOKIE_NAME } from "../modules/auth/auth.tokens";

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: `${env.APP_NAME} API`,
    version: "0.4.0",
    description:
      "REST API for Bloom & Bliss Fresh Flower E-Commerce (Sri Lanka). Phases 3–4: Auth, Users, Addresses, Catalog, Cloudinary Images, and Inventory.",
  },
  servers: [{ url: "/api/v1", description: "API v1" }],
  tags: [
    { name: "Health", description: "Service health probe" },
    { name: "Auth", description: "Authentication, session refresh, and password recovery" },
    { name: "Users", description: "Authenticated customer profile and account management" },
    { name: "Addresses", description: "Customer shipping & billing addresses" },
    { name: "Catalog", description: "Public flower categories and products" },
    { name: "Admin Catalog", description: "Admin-only category, product, variant, and image management" },
    { name: "Admin Inventory", description: "Admin-only transactional inventory and stock movement ledger" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "15-minute access JWT issued on login, registration, or token refresh.",
      },
      refreshCookie: {
        type: "apiKey",
        in: "cookie",
        name: REFRESH_COOKIE_NAME,
        description: "HttpOnly refresh token cookie scoped to /api/v1/auth.",
      },
    },
    schemas: {
      ErrorEnvelope: {
        type: "object",
        required: ["success", "error", "requestId"],
        properties: {
          success: { type: "boolean", example: false },
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", example: "VALIDATION_ERROR" },
              message: { type: "string", example: "Validation failed" },
              details: { type: "object" },
            },
          },
          requestId: { type: "string", format: "uuid" },
        },
      },
      PublicUser: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          firstName: { type: "string" },
          lastName: { type: "string" },
          phone: { type: "string", nullable: true, example: "+94771234567" },
          role: { type: "string", enum: ["CUSTOMER", "ADMIN"] },
          isActive: { type: "boolean" },
          emailVerifiedAt: { type: "string", format: "date-time", nullable: true },
          lastLoginAt: { type: "string", format: "date-time", nullable: true },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      AuthResponseData: {
        type: "object",
        properties: {
          user: { $ref: "#/components/schemas/PublicUser" },
          accessToken: { type: "string" },
          expiresIn: { type: "string", example: "15m" },
        },
      },
      Address: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          label: { type: "string", nullable: true, example: "Home" },
          type: { type: "string", enum: ["SHIPPING", "BILLING", "BOTH"] },
          recipientName: { type: "string", example: "Nimali Perera" },
          phone: { type: "string", example: "+94771234567" },
          line1: { type: "string", example: "No. 42, Flower Road" },
          line2: { type: "string", nullable: true, example: "Colombo 07" },
          city: { type: "string", example: "Colombo" },
          district: { type: "string", nullable: true, example: "Colombo" },
          province: { type: "string", nullable: true, example: "Western" },
          postalCode: { type: "string", nullable: true, example: "00700" },
          country: { type: "string", example: "Sri Lanka" },
          isDefault: { type: "boolean" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Health check",
        responses: { "200": { description: "Service healthy" } },
      },
    },
    "/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Register a new customer account",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "firstName", "lastName"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                  firstName: { type: "string" },
                  lastName: { type: "string" },
                  phone: { type: "string", example: "0771234567" },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Customer registered; sets HttpOnly refresh cookie" },
          "400": { description: "Validation error" },
          "409": { description: "Email already registered" },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Customer or user login",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Authenticated; sets HttpOnly refresh cookie" },
          "401": { description: "Invalid credentials" },
          "403": { description: "Account inactive" },
        },
      },
    },
    "/auth/admin/login": {
      post: {
        tags: ["Auth"],
        summary: "Administrator login (requires ADMIN role)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Admin authenticated" },
          "401": { description: "Invalid credentials" },
          "403": { description: "Not an administrator or account deactivated" },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Auth"],
        summary: "Rotate refresh token cookie and issue a new access token",
        security: [{ refreshCookie: [] }],
        responses: {
          "200": { description: "Token rotated" },
          "401": { description: "Missing, expired, invalid, or reused refresh token" },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke refresh token family and clear cookie",
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Request a password reset link",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: { email: { type: "string", format: "email" } },
              },
            },
          },
        },
        responses: { "200": { description: "Generic confirmation response" } },
      },
    },
    "/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Reset password with single-use reset token",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["token", "newPassword"],
                properties: {
                  token: { type: "string" },
                  newPassword: { type: "string", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Password reset and active sessions revoked" },
          "400": { description: "Invalid or expired reset token" },
        },
      },
    },
    "/auth/change-password": {
      post: {
        tags: ["Auth"],
        summary: "Change password for the currently authenticated user",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["currentPassword", "newPassword"],
                properties: {
                  currentPassword: { type: "string" },
                  newPassword: { type: "string", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Password updated" },
          "401": { description: "Incorrect current password or unauthenticated" },
        },
      },
    },
    "/users/me": {
      get: {
        tags: ["Users"],
        summary: "Get current user profile",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Public user profile" } },
      },
    },
    "/users/me/profile": {
      patch: {
        tags: ["Users"],
        summary: "Update current user profile (name, phone)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  firstName: { type: "string" },
                  lastName: { type: "string" },
                  phone: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Updated profile" } },
      },
    },
    "/users/me/details": {
      get: {
        tags: ["Users"],
        summary: "Get customer details and account summary counts",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Customer details & summary" } },
      },
    },
    "/users/me/account": {
      patch: {
        tags: ["Users"],
        summary: "Update account information (including email with currentPassword verification)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  email: { type: "string", format: "email" },
                  currentPassword: { type: "string" },
                  firstName: { type: "string" },
                  lastName: { type: "string" },
                  phone: { type: "string", nullable: true },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Account updated" } },
      },
    },
    "/users/me/password": {
      post: {
        tags: ["Users"],
        summary: "Change password for current user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Password changed" } },
      },
    },
    "/users/{id}": {
      get: {
        tags: ["Users"],
        summary: "Admin-only lookup of a user by ID",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "User details" },
          "403": { description: "Forbidden for non-admin roles" },
        },
      },
    },
    "/addresses": {
      get: {
        tags: ["Addresses"],
        summary: "List current customer's saved addresses",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "type",
            in: "query",
            required: false,
            schema: { type: "string", enum: ["SHIPPING", "BILLING", "BOTH"] },
          },
        ],
        responses: { "200": { description: "Address list" } },
      },
      post: {
        tags: ["Addresses"],
        summary: "Create a new customer address",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["recipientName", "phone", "line1", "city"],
                properties: {
                  label: { type: "string", nullable: true },
                  type: { type: "string", enum: ["SHIPPING", "BILLING", "BOTH"] },
                  recipientName: { type: "string" },
                  phone: { type: "string" },
                  line1: { type: "string" },
                  line2: { type: "string", nullable: true },
                  city: { type: "string" },
                  district: { type: "string", nullable: true },
                  province: { type: "string", nullable: true },
                  postalCode: { type: "string", nullable: true },
                  country: { type: "string", default: "Sri Lanka" },
                  isDefault: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: { "201": { description: "Address created" } },
      },
    },
    "/addresses/{id}": {
      get: {
        tags: ["Addresses"],
        summary: "Get an owned address by ID",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Address" }, "404": { description: "Not found" } },
      },
      patch: {
        tags: ["Addresses"],
        summary: "Update an owned address",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Updated address" } },
      },
      delete: {
        tags: ["Addresses"],
        summary: "Soft-delete an owned address",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Deleted" } },
      },
    },
    "/addresses/{id}/default": {
      patch: {
        tags: ["Addresses"],
        summary: "Mark an owned address as default for its purpose",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { "200": { description: "Default updated" } },
      },
    },
    "/categories": {
      get: {
        tags: ["Catalog"],
        summary: "List active public flower categories",
        responses: { "200": { description: "Active categories ordered by sortOrder" } },
      },
    },
    "/categories/{slug}": {
      get: {
        tags: ["Catalog"],
        summary: "Get active public category by slug",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Category details" }, "404": { description: "Not found" } },
      },
    },
    "/products": {
      get: {
        tags: ["Catalog"],
        summary: "List active & available products with pagination, search, filters, and sorting",
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 12 } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "minPrice", in: "query", schema: { type: "number" } },
          { name: "maxPrice", in: "query", schema: { type: "number" } },
          { name: "featured", in: "query", schema: { type: "boolean" } },
          { name: "available", in: "query", schema: { type: "boolean" } },
          {
            name: "sort",
            in: "query",
            schema: { type: "string", enum: ["newest", "price_asc", "price_desc", "popularity"] },
          },
        ],
        responses: { "200": { description: "Paginated public products" } },
      },
    },
    "/products/featured": {
      get: {
        tags: ["Catalog"],
        summary: "List featured active products",
        responses: { "200": { description: "Featured products" } },
      },
    },
    "/products/{slug}": {
      get: {
        tags: ["Catalog"],
        summary: "Get active public product details by slug",
        parameters: [{ name: "slug", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Product details" }, "404": { description: "Not found" } },
      },
    },
    "/admin/categories": {
      get: {
        tags: ["Admin Catalog"],
        summary: "List all categories (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Categories list" } },
      },
      post: {
        tags: ["Admin Catalog"],
        summary: "Create category (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Category created" } },
      },
    },
    "/admin/categories/{id}": {
      get: {
        tags: ["Admin Catalog"],
        summary: "Get category by ID (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Category" } },
      },
      patch: {
        tags: ["Admin Catalog"],
        summary: "Update category (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Updated category" } },
      },
      delete: {
        tags: ["Admin Catalog"],
        summary: "Archive/delete category (blocks if non-archived products depend on it unless reassigned)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Category archived" }, "409": { description: "Has dependent products" } },
      },
    },
    "/admin/products": {
      get: {
        tags: ["Admin Catalog"],
        summary: "List products (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated admin products" } },
      },
      post: {
        tags: ["Admin Catalog"],
        summary: "Create product with variants and initial inventory (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Product created" } },
      },
    },
    "/admin/products/{id}": {
      get: {
        tags: ["Admin Catalog"],
        summary: "Get product by ID with full inventory & images (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Product" } },
      },
      patch: {
        tags: ["Admin Catalog"],
        summary: "Update product (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Updated product" } },
      },
      delete: {
        tags: ["Admin Catalog"],
        summary: "Soft-delete/archive product (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Product archived" } },
      },
    },
    "/admin/images/sign": {
      post: {
        tags: ["Admin Catalog"],
        summary: "Generate signed Cloudinary upload parameters without exposing API secret",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Signed parameters" }, "503": { description: "Cloudinary not configured" } },
      },
    },
    "/admin/products/{productId}/images/upload": {
      post: {
        tags: ["Admin Catalog"],
        summary: "Validate (MIME + size + magic bytes) and upload product image to Cloudinary",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Uploaded product image" } },
      },
    },
    "/admin/inventory": {
      get: {
        tags: ["Admin Inventory"],
        summary: "List inventory across variants (admin)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated inventory" } },
      },
    },
    "/admin/inventory/low-stock": {
      get: {
        tags: ["Admin Inventory"],
        summary: "List low-stock inventory alerts (availableStock <= lowStockThreshold)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Low-stock variants" } },
      },
    },
    "/admin/inventory/movements": {
      get: {
        tags: ["Admin Inventory"],
        summary: "List stock movement audit history",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Paginated stock movements" } },
      },
    },
    "/admin/inventory/{variantId}": {
      get: {
        tags: ["Admin Inventory"],
        summary: "Get variant inventory and recent stock movements",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Variant inventory" } },
      },
      put: {
        tags: ["Admin Inventory"],
        summary: "Set exact on-hand stock with mandatory reason (transactional)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Updated inventory" } },
      },
    },
    "/admin/inventory/{variantId}/adjust": {
      post: {
        tags: ["Admin Inventory"],
        summary: "Adjust on-hand stock by signed delta with mandatory reason (transactional)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Adjusted inventory" } },
      },
    },
  },
};
