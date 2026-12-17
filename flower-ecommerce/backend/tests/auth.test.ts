import request from "supertest";
import { prisma } from "../src/database/prisma";
import { getLatestDevResetToken } from "../src/modules/auth/auth.mailer";
import { hashToken, REFRESH_COOKIE_NAME } from "../src/modules/auth/auth.tokens";
import {
  app,
  cleanupTestUsers,
  createTestAdmin,
  extractCookieValue,
  extractRefreshCookie,
  registerTestCustomer,
  uniqueEmail,
} from "./helpers";

describe("Phase 3 – Authentication & Session Security", () => {
  afterAll(async () => {
    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  describe("Registration & Duplicate Email", () => {
    it("registers a customer, normalizes Sri Lankan phone, hashes password & refresh token, and strips sensitive fields", async () => {
      const email = uniqueEmail("reg");
      const rawPassword = "StrongPassword123";

      const res = await request(app).post("/api/v1/auth/register").send({
        email,
        password: rawPassword,
        firstName: "Kasun",
        lastName: "Silva",
        phone: "077 456 7890",
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.requestId).toBeDefined();
      expect(res.headers["x-request-id"]).toBe(res.body.requestId);

      const { user, accessToken, expiresIn } = res.body.data;
      expect(user.email).toBe(email);
      expect(user.phone).toBe("+94774567890");
      expect(user.role).toBe("CUSTOMER");
      expect(user.passwordHash).toBeUndefined();
      expect(user.deletedAt).toBeUndefined();
      expect(typeof accessToken).toBe("string");
      expect(expiresIn).toBe("15m");

      // Verify HttpOnly cookie attributes
      const setCookie = res.headers["set-cookie"] as unknown as string[];
      expect(setCookie).toBeDefined();
      const refreshHeader = setCookie.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`))!;
      expect(refreshHeader).toContain("HttpOnly");
      expect(refreshHeader).toContain("Path=/api/v1/auth");

      // Verify DB stores Argon2id password hash & HMAC refresh token hash (never plaintext)
      const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(dbUser.passwordHash).not.toBe(rawPassword);
      expect(dbUser.passwordHash.startsWith("$argon2id$")).toBe(true);

      const cookiePair = extractRefreshCookie(setCookie);
      const rawRefresh = extractCookieValue(cookiePair);
      const tokens = await prisma.refreshToken.findMany({ where: { userId: user.id } });
      expect(tokens).toHaveLength(1);
      expect(tokens[0].tokenHash).not.toBe(rawRefresh);
      expect(tokens[0].tokenHash).toBe(hashToken(rawRefresh));
    });

    it("rejects duplicate email registration with 409 CONFLICT", async () => {
      const { email } = await registerTestCustomer();

      const dup = await request(app).post("/api/v1/auth/register").send({
        email: email.toUpperCase(),
        password: "AnotherPassword123",
        firstName: "Dup",
        lastName: "User",
      });

      expect(dup.status).toBe(409);
      expect(dup.body.success).toBe(false);
      expect(dup.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
    });

    it("validates weak password and invalid Sri Lankan phone with 400 VALIDATION_ERROR", async () => {
      const res = await request(app).post("/api/v1/auth/register").send({
        email: uniqueEmail("bad"),
        password: "short",
        firstName: "A",
        lastName: "B",
        phone: "12345",
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("Login, Invalid Credentials & Account Status", () => {
    it("authenticates customer with valid credentials and rejects wrong password", async () => {
      const { email, password } = await registerTestCustomer();

      const badRes = await request(app).post("/api/v1/auth/login").send({
        email,
        password: "WrongPassword999",
      });
      expect(badRes.status).toBe(401);
      expect(badRes.body.error.code).toBe("INVALID_CREDENTIALS");

      const okRes = await request(app).post("/api/v1/auth/login").send({
        email,
        password,
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.accessToken).toBeDefined();
      expect(extractRefreshCookie(okRes.headers["set-cookie"])).not.toBeNull();
    });

    it("blocks inactive and soft-deleted accounts from logging in or using existing tokens", async () => {
      const { user, email, password, accessToken } = await registerTestCustomer();

      // Deactivate user
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

      const loginInactive = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      expect(loginInactive.status).toBe(403);
      expect(loginInactive.body.error.code).toBe("ACCOUNT_INACTIVE");

      const meInactive = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${accessToken}`);
      expect(meInactive.status).toBe(403);

      // Soft-delete user
      await prisma.user.update({
        where: { id: user.id },
        data: { isActive: true, deletedAt: new Date() },
      });

      const loginDeleted = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password });
      expect(loginDeleted.status).toBe(401);

      const meDeleted = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${accessToken}`);
      expect(meDeleted.status).toBe(401);
    });

    it("enforces ADMIN role on /auth/admin/login and records admin audit log", async () => {
      const customer = await registerTestCustomer();

      const customerAttempt = await request(app).post("/api/v1/auth/admin/login").send({
        email: customer.email,
        password: customer.password,
      });
      expect(customerAttempt.status).toBe(403);

      const admin = await createTestAdmin();
      const adminAttempt = await request(app).post("/api/v1/auth/admin/login").send({
        email: admin.email,
        password: admin.password,
      });
      expect(adminAttempt.status).toBe(200);
      expect(adminAttempt.body.data.user.role).toBe("ADMIN");

      const audit = await prisma.auditLog.findFirst({
        where: { actorId: admin.user.id, action: "admin.login" },
      });
      expect(audit).not.toBeNull();
    });
  });

  describe("Refresh Token Rotation, Reuse Detection & Logout", () => {
    it("rotates refresh tokens on /auth/refresh and links replacedById", async () => {
      const { user, refreshCookie } = await registerTestCustomer();
      expect(refreshCookie).not.toBeNull();

      const refreshRes = await request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", [refreshCookie!]);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.accessToken).toBeDefined();

      const rotatedCookie = extractRefreshCookie(refreshRes.headers["set-cookie"]);
      expect(rotatedCookie).not.toBeNull();
      expect(rotatedCookie).not.toBe(refreshCookie);

      const oldRecord = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hashToken(extractCookieValue(refreshCookie)) },
      });
      const newRecord = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hashToken(extractCookieValue(rotatedCookie)) },
      });

      expect(oldRecord.revokedAt).not.toBeNull();
      expect(oldRecord.replacedById).toBe(newRecord.id);
      expect(newRecord.familyId).toBe(oldRecord.familyId);
      expect(newRecord.userId).toBe(user.id);
    });

    it("detects refresh token reuse and revokes the entire token family", async () => {
      const { refreshCookie: token1 } = await registerTestCustomer();

      // Legitimate rotation: token1 -> token2
      const rot1 = await request(app).post("/api/v1/auth/refresh").set("Cookie", [token1!]);
      expect(rot1.status).toBe(200);
      const token2 = extractRefreshCookie(rot1.headers["set-cookie"])!;

      // Replay stolen/already-rotated token1 -> triggers family revocation!
      const replay = await request(app).post("/api/v1/auth/refresh").set("Cookie", [token1!]);
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");

      // Now even token2 (the latest child in the same family) must be rejected!
      const afterCompromise = await request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", [token2]);
      expect(afterCompromise.status).toBe(401);
      expect(afterCompromise.body.error.code).toBe("REFRESH_TOKEN_REUSED");
    });

    it("revokes refresh session and clears cookie on logout", async () => {
      const { refreshCookie } = await registerTestCustomer();

      const logoutRes = await request(app)
        .post("/api/v1/auth/logout")
        .set("Cookie", [refreshCookie!]);
      expect(logoutRes.status).toBe(200);

      const retryRefresh = await request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", [refreshCookie!]);
      expect(retryRefresh.status).toBe(401);
    });
  });

  describe("Forgot Password, Reset Password & Change Password", () => {
    it("issues a single-use reset token, updates password, and revokes active refresh tokens", async () => {
      const { email, refreshCookie } = await registerTestCustomer();

      // Non-existent email returns 200 without leaking enumeration
      const unknownForgot = await request(app)
        .post("/api/v1/auth/forgot-password")
        .send({ email: uniqueEmail("nobody") });
      expect(unknownForgot.status).toBe(200);

      const forgotRes = await request(app)
        .post("/api/v1/auth/forgot-password")
        .send({ email });
      expect(forgotRes.status).toBe(200);

      const dispatch = getLatestDevResetToken(email);
      expect(dispatch).toBeDefined();

      const newPassword = "BrandNewPassword456";
      const resetRes = await request(app).post("/api/v1/auth/reset-password").send({
        token: dispatch!.token,
        newPassword,
      });
      expect(resetRes.status).toBe(200);

      // Single-use enforcement: reusing the same reset token fails
      const reuseReset = await request(app).post("/api/v1/auth/reset-password").send({
        token: dispatch!.token,
        newPassword: "AnotherPassword789",
      });
      expect(reuseReset.status).toBe(400);
      expect(reuseReset.body.error.code).toBe("INVALID_RESET_TOKEN");

      // Old refresh token was revoked by password reset
      const oldRefresh = await request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", [refreshCookie!]);
      expect(oldRefresh.status).toBe(401);

      // Login succeeds with new password
      const loginNew = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password: newPassword });
      expect(loginNew.status).toBe(200);
    });

    it("changes password when currentPassword matches and rejects wrong currentPassword", async () => {
      const { email, password, accessToken } = await registerTestCustomer();

      const wrongCurrent = await request(app)
        .post("/api/v1/auth/change-password")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          currentPassword: "WrongCurrentPassword1",
          newPassword: "UpdatedPassword789",
        });
      expect(wrongCurrent.status).toBe(401);

      const okChange = await request(app)
        .post("/api/v1/auth/change-password")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          currentPassword: password,
          newPassword: "UpdatedPassword789",
        });
      expect(okChange.status).toBe(200);

      const loginUpdated = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password: "UpdatedPassword789" });
      expect(loginUpdated.status).toBe(200);
    });
  });
});
