import request from "supertest";
import { prisma } from "../src/database/prisma";
import {
  app,
  cleanupTestUsers,
  createTestAdmin,
  registerTestCustomer,
  uniqueEmail,
} from "./helpers";

describe("Phase 3 – Users, Addresses, RBAC & Ownership Isolation", () => {
  afterAll(async () => {
    await cleanupTestUsers();
    await prisma.$disconnect();
  });

  describe("User Profile, Account Updates & Role Authorization", () => {
    it("gets and updates current customer profile and account details without exposing hashes", async () => {
      const customer = await registerTestCustomer();

      const meRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${customer.accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.email).toBe(customer.email);
      expect(meRes.body.data.user.passwordHash).toBeUndefined();

      const patchProfile = await request(app)
        .patch("/api/v1/users/me/profile")
        .set("Authorization", `Bearer ${customer.accessToken}`)
        .send({ firstName: "Dilani", lastName: "Fernando", phone: "+94 71 987 6543" });
      expect(patchProfile.status).toBe(200);
      expect(patchProfile.body.data.user.firstName).toBe("Dilani");
      expect(patchProfile.body.data.user.phone).toBe("+94719876543");

      // Changing email requires currentPassword
      const newEmail = uniqueEmail("updated");
      const missingPw = await request(app)
        .patch("/api/v1/users/me/account")
        .set("Authorization", `Bearer ${customer.accessToken}`)
        .send({ email: newEmail });
      expect(missingPw.status).toBe(400);

      const updateAcct = await request(app)
        .patch("/api/v1/users/me/account")
        .set("Authorization", `Bearer ${customer.accessToken}`)
        .send({ email: newEmail, currentPassword: customer.password });
      expect(updateAcct.status).toBe(200);
      expect(updateAcct.body.data.user.email).toBe(newEmail);

      const detailsRes = await request(app)
        .get("/api/v1/users/me/details")
        .set("Authorization", `Bearer ${customer.accessToken}`);
      expect(detailsRes.status).toBe(200);
      expect(detailsRes.body.data.summary).toEqual({
        addressCount: 0,
        orderCount: 0,
        wishlistCount: 0,
        unreadNotificationCount: 0,
      });
    });

    it("enforces role-based authorization on admin-only user lookup (/users/:id)", async () => {
      const customerA = await registerTestCustomer();
      const customerB = await registerTestCustomer();

      // Customer cannot call admin-only endpoint
      const forbiddenRes = await request(app)
        .get(`/api/v1/users/${customerB.user.id}`)
        .set("Authorization", `Bearer ${customerA.accessToken}`);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe("FORBIDDEN");

      // Admin succeeds
      const admin = await createTestAdmin();
      const adminLogin = await request(app).post("/api/v1/auth/admin/login").send({
        email: admin.email,
        password: admin.password,
      });
      const adminToken = adminLogin.body.data.accessToken as string;

      const allowedRes = await request(app)
        .get(`/api/v1/users/${customerB.user.id}`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.body.data.user.id).toBe(customerB.user.id);
      expect(allowedRes.body.data.user.passwordHash).toBeUndefined();
    });
  });

  describe("Address CRUD & Default-Per-Purpose Transactional Invariants", () => {
    it("creates, updates, sets default per purpose (SHIPPING / BILLING / BOTH), and deletes addresses", async () => {
      const { accessToken } = await registerTestCustomer();

      // First SHIPPING address auto-becomes default
      const ship1 = await request(app)
        .post("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          label: "Home",
          type: "SHIPPING",
          recipientName: "Nimali Perera",
          phone: "0771112233",
          line1: "42 Flower Road",
          line2: "Cinnamon Gardens",
          city: "Colombo",
          district: "Colombo",
          province: "Western",
          postalCode: "00700",
        });
      expect(ship1.status).toBe(201);
      expect(ship1.body.data.address.isDefault).toBe(true);
      expect(ship1.body.data.address.phone).toBe("+94771112233");

      // First BILLING address can ALSO be default simultaneously (different purpose)
      const bill1 = await request(app)
        .post("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          label: "Billing Office",
          type: "BILLING",
          recipientName: "Nimali Perera",
          phone: "0112345678",
          line1: "100 York Street",
          city: "Colombo",
          isDefault: true,
        });
      expect(bill1.status).toBe(201);
      expect(bill1.body.data.address.isDefault).toBe(true);

      // Second SHIPPING address with isDefault=true must unset ship1, while leaving bill1 default!
      const ship2 = await request(app)
        .post("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          label: "Parents House",
          type: "SHIPPING",
          recipientName: "Sunil Perera",
          phone: "0712223344",
          line1: "18 Lake View",
          city: "Kandy",
          province: "Central",
          isDefault: true,
        });
      expect(ship2.status).toBe(201);

      const listAfterShip2 = await request(app)
        .get("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`);
      expect(listAfterShip2.status).toBe(200);
      const byId = new Map<string, { isDefault: boolean; type: string }>(
        listAfterShip2.body.data.addresses.map((a: { id: string; isDefault: boolean; type: string }) => [
          a.id,
          a,
        ]),
      );
      expect(byId.get(ship1.body.data.address.id)?.isDefault).toBe(false);
      expect(byId.get(ship2.body.data.address.id)?.isDefault).toBe(true);
      expect(byId.get(bill1.body.data.address.id)?.isDefault).toBe(true);

      // Setting a BOTH address as default clears BOTH shipping and billing defaults
      const bothAddr = await request(app)
        .post("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          label: "Studio",
          type: "BOTH",
          recipientName: "Nimali Perera",
          phone: "0763334455",
          line1: "55 Galle Road",
          city: "Dehiwala",
          isDefault: false,
        });
      expect(bothAddr.status).toBe(201);
      expect(bothAddr.body.data.address.isDefault).toBe(false);

      const setBothDefault = await request(app)
        .patch(`/api/v1/addresses/${bothAddr.body.data.address.id}/default`)
        .set("Authorization", `Bearer ${accessToken}`);
      expect(setBothDefault.status).toBe(200);

      const listAfterBoth = await request(app)
        .get("/api/v1/addresses")
        .set("Authorization", `Bearer ${accessToken}`);
      const defaultsNow = listAfterBoth.body.data.addresses.filter(
        (a: { isDefault: boolean }) => a.isDefault,
      );
      expect(defaultsNow).toHaveLength(1);
      expect(defaultsNow[0].id).toBe(bothAddr.body.data.address.id);

      // Update address fields
      const updated = await request(app)
        .patch(`/api/v1/addresses/${ship1.body.data.address.id}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ city: "Rajagiriya", line1: "99 Parliament Road" });
      expect(updated.status).toBe(200);
      expect(updated.body.data.address.city).toBe("Rajagiriya");

      // Soft-delete address
      const delRes = await request(app)
        .delete(`/api/v1/addresses/${ship1.body.data.address.id}`)
        .set("Authorization", `Bearer ${accessToken}`);
      expect(delRes.status).toBe(200);

      const getDeleted = await request(app)
        .get(`/api/v1/addresses/${ship1.body.data.address.id}`)
        .set("Authorization", `Bearer ${accessToken}`);
      expect(getDeleted.status).toBe(404);
    });

    it("strictly prevents a customer from viewing, modifying, setting default on, or deleting another customer's address", async () => {
      const alice = await registerTestCustomer();
      const mallory = await registerTestCustomer();

      const created = await request(app)
        .post("/api/v1/addresses")
        .set("Authorization", `Bearer ${alice.accessToken}`)
        .send({
          label: "Alice Private Home",
          type: "SHIPPING",
          recipientName: "Alice",
          phone: "0775556677",
          line1: "12 Secret Lane",
          city: "Colombo",
        });
      expect(created.status).toBe(201);
      const aliceAddressId = created.body.data.address.id as string;

      // Mallory list does not include Alice's address
      const malloryList = await request(app)
        .get("/api/v1/addresses")
        .set("Authorization", `Bearer ${mallory.accessToken}`);
      expect(malloryList.body.data.addresses).toHaveLength(0);

      // Mallory GET by ID -> 404
      const malloryGet = await request(app)
        .get(`/api/v1/addresses/${aliceAddressId}`)
        .set("Authorization", `Bearer ${mallory.accessToken}`);
      expect(malloryGet.status).toBe(404);

      // Mallory PATCH -> 404
      const malloryPatch = await request(app)
        .patch(`/api/v1/addresses/${aliceAddressId}`)
        .set("Authorization", `Bearer ${mallory.accessToken}`)
        .send({ line1: "Hijacked Street" });
      expect(malloryPatch.status).toBe(404);

      // Mallory set default -> 404
      const malloryDefault = await request(app)
        .patch(`/api/v1/addresses/${aliceAddressId}/default`)
        .set("Authorization", `Bearer ${mallory.accessToken}`);
      expect(malloryDefault.status).toBe(404);

      // Mallory DELETE -> 404
      const malloryDelete = await request(app)
        .delete(`/api/v1/addresses/${aliceAddressId}`)
        .set("Authorization", `Bearer ${mallory.accessToken}`);
      expect(malloryDelete.status).toBe(404);

      // Verify Alice's address remains intact
      const aliceGet = await request(app)
        .get(`/api/v1/addresses/${aliceAddressId}`)
        .set("Authorization", `Bearer ${alice.accessToken}`);
      expect(aliceGet.status).toBe(200);
      expect(aliceGet.body.data.address.line1).toBe("12 Secret Lane");
    });
  });
});
