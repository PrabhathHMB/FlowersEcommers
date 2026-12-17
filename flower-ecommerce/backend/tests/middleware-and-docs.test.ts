import request from "supertest";
import { app } from "./helpers";

describe("Phase 3 – Middleware, Security Headers, Swagger & Rate Limiting", () => {
  it("echoes valid x-request-id and sets Helmet headers on /api/v1/health", async () => {
    const res = await request(app)
      .get("/api/v1/health")
      .set("x-request-id", "client-corr-12345");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe("client-corr-12345");
    expect(res.body.requestId).toBe("client-corr-12345");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("serves OpenAPI JSON at /api/docs.json and Swagger UI at /api/docs/", async () => {
    const jsonRes = await request(app).get("/api/docs.json");
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.body.openapi).toBe("3.0.3");
    expect(jsonRes.body.paths["/auth/register"]).toBeDefined();
    expect(jsonRes.body.paths["/users/me"]).toBeDefined();
    expect(jsonRes.body.paths["/addresses"]).toBeDefined();

    const uiRes = await request(app).get("/api/docs/");
    expect(uiRes.status).toBe(200);
    expect(uiRes.text).toContain("swagger-ui");
  });

  it("denies unauthorized CORS origins while allowing configured origin", async () => {
    const allowed = await request(app)
      .get("/api/v1/health")
      .set("Origin", "http://localhost:3000");
    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");

    const denied = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://evil.example.com");
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("CORS_ORIGIN_DENIED");
  });

  it("enforces authRateLimiter when enabled", async () => {
    process.env.FORCE_RATE_LIMIT = "true";
    try {
      let lastStatus = 200;
      for (let i = 0; i < 22; i++) {
        const res = await request(app).post("/api/v1/auth/login").send({});
        lastStatus = res.status;
        if (lastStatus === 429) break;
      }
      expect(lastStatus).toBe(429);
    } finally {
      delete process.env.FORCE_RATE_LIMIT;
    }
  });
});
