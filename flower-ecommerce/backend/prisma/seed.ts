/**
 * DEVELOPMENT SEED – never run against production.
 * Idempotent: safe to run repeatedly (upserts by natural keys).
 * Image URLs come from prisma/seed-images.json (Wikimedia Commons thumbnails, HTTP-verified;
 * licences/sources are recorded in that file). Real product photography is uploaded to Cloudinary via admin.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import argon2 from "argon2";
import { PrismaClient, Prisma } from "@prisma/client";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed in production.");
  process.exit(1);
}

const prisma = new PrismaClient();
const images: Record<string, { url: string }> = JSON.parse(
  fs.readFileSync(path.join(__dirname, "seed-images.json"), "utf8"),
);
const img = (title: string) => {
  const i = images[title];
  if (!i) throw new Error(`Seed image not found/verified: ${title}`);
  return i.url;
};
const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const roundTo50 = (n: number) => Math.round(n / 50) * 50;

// ───────────── Categories ─────────────
const categories: { name: string; description: string; image: string }[] = [
  { name: "Roses", description: "Timeless roses in every colour, hand-tied fresh.", image: "Pink rose bouquet (Unsplash).jpg" },
  { name: "Tulips", description: "Elegant spring tulips with silky petals.", image: "Luxurious red tulips (Unsplash).jpg" },
  { name: "Lilies", description: "Fragrant, statement lilies.", image: "Pink Lily Lilium sp Single Flower 1916px.jpg" },
  { name: "Orchids", description: "Exotic orchids for refined gifting.", image: "White Orchid 1 NBG.jpg" },
  { name: "Sunflowers", description: "Bright, cheerful sunflowers.", image: "Helianthus annuusPFP.jpg" },
  { name: "Mixed Bouquets", description: "Seasonal florist-designed mixed bouquets.", image: "Flower Bouquet-2.jpg" },
  { name: "Birthday Flowers", description: "Colourful bouquets to celebrate birthdays.", image: "Gerbera-daisy.JPG" },
  { name: "Anniversary Flowers", description: "Romantic blooms for anniversaries.", image: "Pink Peony Flower and unopened bud.jpg" },
  { name: "Wedding Flowers", description: "Bridal and wedding florals.", image: "White Peony Blossom.jpg" },
  { name: "Sympathy Flowers", description: "Gentle white tributes to express condolences.", image: "Lilium candidum 1.jpg" },
];

// ───────────── Products ─────────────
interface P {
  name: string; cat: string; price: number; imgs: string[]; short: string;
  featured?: boolean; collections?: string[]; stock?: number; sold?: number; sizes?: "bouquet" | "plant";
}
const products: P[] = [
  { name: "Crimson Romance Roses", cat: "Roses", price: 5500, imgs: ["Red Roses bouquet spray.jpg", "ROSE BOUQUET.jpg"], short: "Deep red long-stem roses, hand-tied with greenery.", featured: true, collections: ["Valentine's Day"], sold: 120 },
  { name: "Blush Pink Roses", cat: "Roses", price: 5000, imgs: ["Pink rose bouquet (Unsplash).jpg", "Pink Rose (17239932629).jpg"], short: "Soft blush roses wrapped in cream paper.", featured: true, sold: 95 },
  { name: "Pure White Roses", cat: "Roses", price: 5000, imgs: ["White rose flower(rosa) 01.jpg", "A pair of white rose 02.jpg"], short: "Classic white roses symbolising new beginnings.", sold: 60 },
  { name: "Sunshine Yellow Roses", cat: "Roses", price: 4800, imgs: ["Yellow rose (1).jpg", "Yellow Flower Bouquet Roses.JPG"], short: "Sunny yellow roses to brighten any day.", sold: 40 },
  { name: "Sunset Rose Medley", cat: "Roses", price: 5200, imgs: ["Red and yellow rose (52439342).jpg", "BOUQUET DE ROSES.JPG"], short: "Red and gold roses in a warm sunset palette.", collections: ["Avurudu Specials"], sold: 33 },

  { name: "Ruby Tulip Bouquet", cat: "Tulips", price: 6500, imgs: ["Luxurious red tulips (Unsplash).jpg", "A bouquet of red tulips in a basket.jpg"], short: "Vivid red tulips, wrapped simply.", featured: true, sold: 70 },
  { name: "Pink Tulip Dream", cat: "Tulips", price: 6200, imgs: ["Pink tulip flower.jpg", "Pink tulips field.jpg"], short: "Delicate pink tulips in soft tissue.", sold: 52 },
  { name: "Parrot Tulip Burst", cat: "Tulips", price: 7000, imgs: ["Parrot Tulips (red).jpg", "A bouquet of white and red two-tone tulips in a basket.jpg"], short: "Frilled parrot tulips with dramatic petals.", sold: 25 },
  { name: "Spring Tulip Meadow", cat: "Tulips", price: 6800, imgs: ["Texel - Prins Hendrikpolder - Van der Sterrweg - Tulip flower fields 01.jpg", "Pink tulips field.jpg"], short: "A meadow-inspired armful of mixed tulips.", collections: ["Mother's Day"], sold: 18, stock: 3 },

  { name: "Pink Lily Bouquet", cat: "Lilies", price: 6000, imgs: ["Pink Lily Lilium sp Single Flower 1916px.jpg", "Lilium 'Nochka' 02.jpg"], short: "Fragrant pink oriental lilies.", featured: true, collections: ["Mother's Day"], sold: 64 },
  { name: "Citronella Lily Sunrise", cat: "Lilies", price: 5800, imgs: ["Lily Lilium 'Citronella' Flower.jpg", "Hanson's Lily Lilium hansonii Flower 1637px.jpg"], short: "Golden-yellow lilies with a gentle scent.", sold: 30 },
  { name: "Marco Polo Lilies", cat: "Lilies", price: 6200, imgs: ["Lilium 'Marco Polo' Flower 2580px.jpg", "Pink Lily Lilium sp Single Flower 1916px.jpg"], short: "Large blush-edged lilies, a luxurious classic.", sold: 28 },
  { name: "Golden Lily Trio", cat: "Lilies", price: 5400, imgs: ["Hanson's Lily Lilium hansonii Flower 1637px.jpg", "Lily Lilium 'Citronella' Flower.jpg"], short: "Three stems of warm orange-gold lilies.", sold: 12 },

  { name: "Pure White Orchid", cat: "Orchids", price: 8500, imgs: ["White Orchid 1 NBG.jpg", "White and orange orchid (27877162964).jpg"], short: "Graceful white orchid stems, elegantly presented.", featured: true, collections: ["Mother's Day"], sold: 48, sizes: "plant" },
  { name: "Exotic Orchid Spray", cat: "Orchids", price: 9000, imgs: ["Orchid flower (28020312675).jpg", "Orchid at USBG (18160).jpg"], short: "Exotic coloured orchid sprays.", sold: 22, sizes: "plant" },
  { name: "Singapore Orchid Elegance", cat: "Orchids", price: 9500, imgs: ["Ban Ki-Moon Orchid Flower Singapore Feb23 D72 25479.jpg", "Orchid flower (28020312675).jpg"], short: "Vibrant orchid blooms with a tropical feel.", sold: 15, sizes: "plant" },

  { name: "Sunny Day Sunflowers", cat: "Sunflowers", price: 4200, imgs: ["Sonnenblume Helianthus 1.JPG", "Helianthus annuusPFP.jpg"], short: "Big bright sunflowers that lift every mood.", featured: true, collections: ["Avurudu Specials"], sold: 85 },
  { name: "Golden Sunflower Bunch", cat: "Sunflowers", price: 4000, imgs: ["Sunflower head 2015 G1.jpg", "Helianthus annuus 00038.jpg"], short: "A cheerful bunch of golden sunflowers.", sold: 44 },
  { name: "Sunflower Joy", cat: "Sunflowers", price: 4500, imgs: ["Helianthus annuus 9955.jpg", "Helianthus annuusPFP.jpg"], short: "Sunflowers with seasonal greenery.", sold: 0, stock: 0 },

  { name: "Garden Mix Bouquet", cat: "Mixed Bouquets", price: 5800, imgs: ["Flower Bouquet-2.jpg", "Table at the florist's (Unsplash).jpg"], short: "A florist-designed mix of the day's freshest blooms.", featured: true, collections: ["Avurudu Specials"], sold: 90 },
  { name: "Pastel Garden Bouquet", cat: "Mixed Bouquets", price: 6400, imgs: ["Rose Bouquet (Unsplash).jpg", "Hydrangea pink flower in london.jpg"], short: "Romantic pastels of roses and hydrangea.", sold: 58 },
  { name: "Florist's Choice", cat: "Mixed Bouquets", price: 5000, imgs: ["Table at the florist's (Unsplash).jpg", "BOUQUET DE ROSES.JPG"], short: "Let our florists surprise you with the best of the day.", sold: 77 },

  { name: "Gerbera Party Bouquet", cat: "Birthday Flowers", price: 4500, imgs: ["Gerbera-daisy.JPG", "Gerbera jamesonii.jpg"], short: "Playful gerberas in happy colours.", featured: true, sold: 66 },
  { name: "Birthday Brights", cat: "Birthday Flowers", price: 4800, imgs: ["Gerbera daisy orange002.jpg", "Gerbera daisy - DSC06406.jpg"], short: "Bold, bright blooms for a joyful birthday.", sold: 41 },
  { name: "Happy Birthday Mix", cat: "Birthday Flowers", price: 5300, imgs: ["Gerbera jamesonii.jpg", "Rose Bouquet (Unsplash).jpg"], short: "Roses and gerberas in a celebration bouquet.", sold: 36 },

  { name: "Peony Promise", cat: "Anniversary Flowers", price: 9500, imgs: ["Pink Peony Flower and unopened bud.jpg", "Japanese peony pivoine JdP.jpg"], short: "Lush peonies to celebrate lasting love.", featured: true, collections: ["Valentine's Day"], sold: 29 },
  { name: "Eternal Love Roses", cat: "Anniversary Flowers", price: 7500, imgs: ["ROSE BOUQUET.jpg", "Pink rose bouquet (Unsplash).jpg"], short: "A generous bouquet of romantic roses.", collections: ["Valentine's Day"], sold: 54 },

  { name: "Bridal White Peony", cat: "Wedding Flowers", price: 12000, imgs: ["White Peony Blossom.jpg", "Big white peony flower photo.jpg"], short: "Elegant white peonies for the bride.", sold: 14 },
  { name: "Hydrangea Bridal Cloud", cat: "Wedding Flowers", price: 11000, imgs: ["Hydrangea flower white.jpg", "Hydrangea macrophylla - Hortensia hydrangea.jpg"], short: "Soft clouds of white hydrangea.", sold: 10 },
  { name: "Blue Hydrangea Elegance", cat: "Wedding Flowers", price: 10500, imgs: ["Blue Hydrangea (common names hydrangea or hortensia).jpg", "Hydrangea flower white.jpg"], short: "Statement blue hydrangea for wedding décor.", sold: 9 },

  { name: "White Lily Tribute", cat: "Sympathy Flowers", price: 6500, imgs: ["Lilium candidum 1.jpg", "White rose flower(rosa) 01.jpg"], short: "Serene white lilies, a gentle expression of sympathy.", sold: 20 },
  { name: "Serene White Gladiolus", cat: "Sympathy Flowers", price: 7000, imgs: ["Gladiolus white 01.jpg", "A pair of white rose 02.jpg"], short: "Tall white gladiolus with white roses.", sold: 11 },
];

const collections = [
  { name: "Valentine's Day", description: "Romantic blooms for the one you love.", image: "Red Roses bouquet spray.jpg" },
  { name: "Mother's Day", description: "Thoughtful flowers for mum.", image: "Pink Lily Lilium sp Single Flower 1916px.jpg" },
  { name: "Avurudu Specials", description: "Bright, festive blooms for the Sinhala & Tamil New Year.", image: "Helianthus annuusPFP.jpg" },
];

// ───────────── Delivery configuration (development values; editable by admin) ─────────────
const zones = [
  { name: "Colombo City", fee: 500, freeMin: 15000, cities: ["Colombo", "Dehiwala", "Mount Lavinia", "Nugegoda", "Rajagiriya", "Battaramulla", "Sri Jayawardenepura Kotte", "Maharagama"] },
  { name: "Greater Colombo", fee: 800, freeMin: 20000, cities: ["Moratuwa", "Ratmalana", "Piliyandala", "Kesbewa", "Kaduwela", "Malabe", "Wattala", "Kelaniya", "Ja-Ela", "Kadawatha"] },
  { name: "Gampaha & Kalutara", fee: 1200, freeMin: null, cities: ["Negombo", "Gampaha", "Ragama", "Panadura", "Kalutara"] },
  { name: "Major Cities (Island-wide)", fee: 1800, freeMin: null, cities: ["Kandy", "Galle", "Matara", "Kurunegala", "Anuradhapura", "Jaffna"] },
];
const slots = [
  { label: "Morning (9:00 AM – 12:00 PM)", startTime: "09:00", endTime: "12:00", cutoffMinutes: 180 },
  { label: "Afternoon (12:00 PM – 3:00 PM)", startTime: "12:00", endTime: "15:00", cutoffMinutes: 180 },
  { label: "Evening (3:00 PM – 6:00 PM)", startTime: "15:00", endTime: "18:00", cutoffMinutes: 180 },
  { label: "Late Evening (6:00 PM – 8:00 PM)", startTime: "18:00", endTime: "20:00", cutoffMinutes: 180 },
];

// Business details intentionally left as placeholders – configure in the admin dashboard.
const settings: { key: string; value: Prisma.InputJsonValue; group: string; isPublic: boolean; description: string }[] = [
  { key: "business.name", value: "Bloom & Bliss", group: "business", isPublic: true, description: "Temporary brand name" },
  { key: "business.tagline", value: "Fresh flowers, delivered with love", group: "business", isPublic: true, description: "Storefront tagline" },
  { key: "business.address", value: "", group: "business", isPublic: true, description: "Business address (to be provided)" },
  { key: "business.phone", value: "", group: "business", isPublic: true, description: "Contact phone (to be provided)" },
  { key: "business.email", value: "", group: "business", isPublic: true, description: "Contact e-mail (to be provided)" },
  { key: "business.social", value: { facebook: "", instagram: "", whatsapp: "" }, group: "business", isPublic: true, description: "Social links" },
  { key: "locale.currency", value: "LKR", group: "locale", isPublic: true, description: "ISO 4217 currency" },
  { key: "locale.timezone", value: "Asia/Colombo", group: "locale", isPublic: true, description: "IANA timezone" },
  { key: "locale.country", value: "Sri Lanka", group: "locale", isPublic: true, description: "Country" },
  { key: "orders.minOrderAmount", value: 0, group: "orders", isPublic: true, description: "Minimum order subtotal (LKR)" },
  { key: "orders.maxAdvanceDays", value: 30, group: "orders", isPublic: true, description: "How far ahead delivery can be booked" },
  { key: "payments.codEnabled", value: true, group: "payments", isPublic: true, description: "Cash on delivery enabled" },
  { key: "payments.onlineEnabled", value: false, group: "payments", isPublic: true, description: "PayHere enabled (needs credentials)" },
  { key: "inventory.reservationMinutes", value: 30, group: "inventory", isPublic: false, description: "Stock hold time for unpaid online orders" },
];

async function main() {
  // Settings
  for (const s of settings) {
    await prisma.businessSetting.upsert({ where: { key: s.key }, update: {}, create: s });
  }

  // Zones & slots
  for (const [i, z] of zones.entries()) {
    const zone = await prisma.deliveryZone.upsert({
      where: { name: z.name },
      update: {},
      create: { name: z.name, fee: z.fee, freeDeliveryMinOrder: z.freeMin, sortOrder: i },
    });
    for (const city of z.cities) {
      await prisma.deliveryZoneArea.upsert({ where: { city }, update: {}, create: { city, zoneId: zone.id } });
    }
  }
  if ((await prisma.deliverySlot.count()) === 0) {
    await prisma.deliverySlot.createMany({ data: slots.map((s, i) => ({ ...s, sortOrder: i })) });
  }

  // Users (development accounts only)
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@bloomandbliss.local").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe!Dev123";
  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: { email: adminEmail, passwordHash: await argon2.hash(adminPassword, { type: argon2.argon2id }), firstName: "Dev", lastName: "Admin", role: "ADMIN", emailVerifiedAt: new Date() },
  });
  const customerEmail = "customer@bloomandbliss.local";
  await prisma.user.upsert({
    where: { email: customerEmail },
    update: {},
    create: { email: customerEmail, passwordHash: await argon2.hash("Customer!Dev123", { type: argon2.argon2id }), firstName: "Demo", lastName: "Customer", phone: "0771234567", emailVerifiedAt: new Date() },
  });

  // Categories
  const catBySlug = new Map<string, string>();
  for (const [i, c] of categories.entries()) {
    const slug = slugify(c.name);
    const row = await prisma.category.upsert({
      where: { slug },
      update: {},
      create: { name: c.name, slug, description: c.description, imageUrl: img(c.image), sortOrder: i },
    });
    catBySlug.set(c.name, row.id);
  }

  // Collections
  for (const [i, c] of collections.entries()) {
    await prisma.collection.upsert({
      where: { slug: slugify(c.name) },
      update: {},
      create: { name: c.name, slug: slugify(c.name), description: c.description, imageUrl: img(c.image), sortOrder: i },
    });
  }

  // Products
  for (const p of products) {
    const slug = slugify(p.name);
    const sizes =
      p.sizes === "plant"
        ? [{ n: "Single Stem Spray", m: 1 }, { n: "Double Stem Spray", m: 1.6 }]
        : [{ n: "Small (6 stems)", m: 1 }, { n: "Medium (12 stems)", m: 1.6 }, { n: "Large (24 stems)", m: 2.6 }];
    const prefix = slug.split("-").map((w) => w[0]).join("").toUpperCase() + "-" + slug.length;

    const existing = await prisma.product.findUnique({ where: { slug } });
    if (existing) continue;

    const product = await prisma.product.create({
      data: {
        name: p.name,
        slug,
        shortDescription: p.short,
        description: `${p.short} Each arrangement is hand-tied by our florists using the freshest seasonal stems and delivered with care across Sri Lanka. Add a personalised gift message at checkout.`,
        status: "ACTIVE",
        isFeatured: !!p.featured,
        basePrice: p.price,
        soldCount: p.sold ?? 0,
        categoryId: catBySlug.get(p.cat)!,
        images: { create: p.imgs.map((t, i) => ({ url: img(t), alt: `${p.name} – photo ${i + 1}`, sortOrder: i, isPrimary: i === 0 })) },
        collections: { connect: (p.collections ?? []).map((c) => ({ slug: slugify(c) })) },
      },
    });

    for (const [i, s] of sizes.entries()) {
      const price = roundTo50(p.price * s.m);
      const onHand = p.stock ?? 12 + ((i * 7 + p.name.length) % 25);
      const variant = await prisma.productVariant.create({
        data: { productId: product.id, name: s.n, sku: `${prefix}-${i + 1}`, price, sortOrder: i, compareAtPrice: p.featured && i === 1 ? roundTo50(price * 1.15) : null },
      });
      const inv = await prisma.inventory.create({ data: { variantId: variant.id, onHand, reserved: 0, lowStockThreshold: 5 } });
      await prisma.stockMovement.create({
        data: { inventoryId: inv.id, variantId: variant.id, type: "INITIAL", quantity: onHand, onHandAfter: onHand, reservedAfter: 0, reason: "Seed initial stock" },
      });
    }
  }

  // Coupons (sample)
  const day = 86_400_000;
  const coupons: Prisma.CouponCreateInput[] = [
    { code: "WELCOME10", description: "10% off your first order", type: "PERCENTAGE", value: 10, maxDiscount: 1500, minOrderAmount: 3000, perUserLimit: 1, expiresAt: new Date(Date.now() + 365 * day) },
    { code: "FLAT500", description: "LKR 500 off orders over LKR 5,000", type: "FIXED", value: 500, minOrderAmount: 5000, usageLimit: 500, expiresAt: new Date(Date.now() + 180 * day) },
    { code: "EXPIRED5", description: "Expired sample coupon (for tests)", type: "PERCENTAGE", value: 5, minOrderAmount: 0, expiresAt: new Date(Date.now() - 30 * day) },
  ];
  for (const c of coupons) {
    await prisma.coupon.upsert({ where: { code: c.code }, update: {}, create: c });
  }

  const counts = {
    categories: await prisma.category.count(),
    products: await prisma.product.count(),
    variants: await prisma.productVariant.count(),
    images: await prisma.productImage.count(),
    zones: await prisma.deliveryZone.count(),
    slots: await prisma.deliverySlot.count(),
    coupons: await prisma.coupon.count(),
  };
  console.log("Seed complete:", counts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
