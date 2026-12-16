/**
 * Seeds Bechedaw.com with demo data for all three roles.
 *   npm run seed
 *
 * Creates: categories, admin/buyer/seller accounts (BetterAuth credential hashes),
 * listings, orders, payments, reviews, notifications and a pending seller application.
 */
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { hashPassword } from "better-auth/crypto";
import { env } from "../config/env";
import { Category } from "../models/Category";
import { User } from "../models/User";
import { Listing } from "../models/Listing";
import { Order } from "../models/Order";
import { Payment } from "../models/Payment";
import { Review } from "../models/Review";
import { SellerApplication } from "../models/SellerApplication";
import { Notification } from "../models/Notification";

const avatar = (name: string) =>
  `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=0e7c66,123f36,ff8b3d,7c3aed&fontFamily=Arial&fontSize=38`;

const CATEGORIES = [
  { name: "Electronics", icon: "Smartphone", image: "/images/categories/electronics.jpg", description: "Phones, laptops, gadgets and accessories" },
  { name: "Furniture", icon: "Sofa", image: "/images/categories/furniture.jpg", description: "Sofas, tables, wardrobes and home fittings" },
  { name: "Vehicles", icon: "Car", image: "/images/categories/vehicles.jpg", description: "Cars, bikes, cycles and auto parts" },
  { name: "Books", icon: "BookOpen", image: "/images/categories/books.jpg", description: "Textbooks, novels, guides and stationery" },
  { name: "Fashion", icon: "Shirt", image: "/images/categories/fashion.jpg", description: "Clothing, shoes, bags and accessories" },
  { name: "Home Appliances", icon: "Refrigerator", image: "/images/categories/home-appliances.jpg", description: "Kitchen, cleaning and daily-use appliances" },
  { name: "Sports & Outdoors", icon: "Bike", image: "/images/categories/sports-outdoors.jpg", description: "Fitness gear, cycles and outdoor equipment" },
  { name: "Kids & Toys", icon: "ToyBrick", image: "/images/categories/kids-toys.jpg", description: "Toys, strollers, baby gear and games" },
];

type SeedUser = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: "admin" | "user" | "seller";
  sellerStatus?: "pending" | "approved" | "rejected";
  image: string;
  phone: string;
  address: string;
  businessName?: string;
  businessDescription?: string;
};

const USERS: SeedUser[] = [
  {
    id: randomUUID(),
    name: "Bechedaw Admin",
    email: "admin@bechedaw.com",
    password: "Admin123!",
    role: "admin",
    image: avatar("Bechedaw Admin"),
    phone: "+8801700000001",
    address: "Gulshan, Dhaka",
  },
  {
    id: randomUUID(),
    name: "Rafiul Karim",
    email: "seller@bechedaw.com",
    password: "Seller123!",
    role: "seller",
    sellerStatus: "approved",
    image: avatar("Rafiul Karim"),
    phone: "+8801711111111",
    address: "Dhanmondi, Dhaka",
    businessName: "Rafi's ReUse Corner",
    businessDescription: "Selling verified pre-owned electronics and home goods in Dhaka since 2023.",
  },
  {
    id: randomUUID(),
    name: "Nusrat Jahan",
    email: "buyer@bechedaw.com",
    password: "Buyer123!",
    role: "user",
    image: avatar("Nusrat Jahan"),
    phone: "+8801722222222",
    address: "Uttara, Dhaka",
  },
  {
    id: randomUUID(),
    name: "Tanvir Ahmed",
    email: "seller2@bechedaw.com",
    password: "Seller123!",
    role: "seller",
    sellerStatus: "approved",
    image: avatar("Tanvir Ahmed"),
    phone: "+8801733333333",
    address: "Agrabad, Chattogram",
    businessName: "CTG Second Hand Hub",
    businessDescription: "Chattogram based store for bikes, furniture and appliances.",
  },
  {
    id: randomUUID(),
    name: "Farhana Islam",
    email: "pending@bechedaw.com",
    password: "Seller123!",
    role: "seller",
    sellerStatus: "pending",
    image: avatar("Farhana Islam"),
    phone: "+8801744444444",
    address: "Zindabazar, Sylhet",
    businessName: "Sylhet Style Studio",
    businessDescription: "Pre-owned fashion and accessories from Sylhet.",
  },
  {
    id: randomUUID(),
    name: "Mehedi Hasan",
    email: "user2@bechedaw.com",
    password: "Buyer123!",
    role: "user",
    image: avatar("Mehedi Hasan"),
    phone: "+8801755555555",
    address: "Mirpur, Dhaka",
  },
];

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const LISTINGS = [
  { title: "iPhone 13 Pro 256GB - Sierra Blue", price: 62000, condition: "used", cat: "Electronics", seller: 1, location: "Dhanmondi, Dhaka", views: 342, featured: true, images: ["/images/products/iphone-13-pro.jpg", "/images/products/iphone-13-pro-2.jpg"], desc: "Well maintained iPhone 13 Pro, 256GB. Battery health 89%. Face ID works perfectly. Comes with original box, cable and a Spigen case. No dents or scratches on the screen." },
  { title: "MacBook Air M2 13-inch (8/256)", price: 84500, condition: "like-new", cat: "Electronics", seller: 1, location: "Dhanmondi, Dhaka", views: 289, featured: true, images: ["/images/products/macbook-air-m2.jpg", "/images/products/macbook-air-m2-2.jpg"], desc: "Barely used MacBook Air M2 with only 61 charge cycles. Midnight colour, AppleCare until 2026. Perfect for students and developers. Original charger included." },
  { title: "3-Seater Fabric Sofa (Grey)", price: 24000, condition: "used", cat: "Furniture", seller: 2, location: "Agrabad, Chattogram", views: 156, featured: true, images: ["/images/products/sofa-grey.jpg", "/images/products/sofa-grey-2.jpg"], desc: "Solid wood frame 3-seater sofa in grey fabric. Used for two years in a smoke-free home. No stains or tears. Buyer must arrange pickup or delivery." },
  { title: "Huffy Mountain Bike 26\" (Red)", price: 18500, condition: "used", cat: "Sports & Outdoors", seller: 2, location: "Panchlaish, Chattogram", views: 201, featured: false, images: ["/images/products/mountain-bike.jpg"], desc: "26 inch mountain bike with 21-speed gears and front suspension. Recently serviced with new brake pads. Great for daily commute or weekend trails." },
  { title: "Samsung 32-inch Smart TV", price: 27500, condition: "like-new", cat: "Electronics", seller: 2, location: "Agrabad, Chattogram", views: 178, featured: true, images: ["/images/products/smart-tv.jpg", "/images/products/smart-tv-2.jpg"], desc: "Samsung Crystal UHD 32 inch smart TV, purchased in 2024. Works flawlessly with Netflix and YouTube. Wall mount and remote included." },
  { title: "Engineering Mathematics Textbook Bundle", price: 1200, condition: "used", cat: "Books", seller: 1, location: "Uttara, Dhaka", views: 92, featured: false, images: ["/images/products/math-books.jpg", "/images/products/math-books-2.jpg"], desc: "Set of 4 engineering mathematics books including Thomas' Calculus and Linear Algebra. Highlighted notes inside, pages intact. Ideal for BUET and private university students." },
  { title: "Nike Air Zoom Running Shoes (UK 9)", price: 6800, condition: "used", cat: "Fashion", seller: 2, location: "Gulshan, Chattogram", views: 245, featured: false, images: ["/images/products/nike-shoes.jpg", "/images/products/nike-shoes-2.jpg"], desc: "Authentic Nike Air Zoom running shoes, UK size 9. Used for three months on treadmills only. Outsole and cushioning in great shape." },
  { title: "Sony WH-1000XM4 Noise Cancelling Headphones", price: 19500, condition: "like-new", cat: "Electronics", seller: 1, location: "Dhanmondi, Dhaka", views: 312, featured: true, images: ["/images/products/sony-headphones.jpg", "/images/products/sony-headphones-2.jpg"], desc: "Industry leading noise cancelling headphones in black. Battery lasts 30 hours. Includes hard case, cable and airline adapter. No scratches." },
  { title: "Automatic Washing Machine 8kg", price: 21000, condition: "used", cat: "Home Appliances", seller: 2, location: "Agrabad, Chattogram", views: 133, featured: false, images: ["/images/products/washing-machine.jpg"], desc: "Front load automatic washing machine, 8kg capacity. Two years old, all programs working. Recently deep cleaned. Slight dent on the top cover." },
  { title: "Canon EOS 2000D DSLR with 18-55mm Lens", price: 38000, condition: "used", cat: "Electronics", seller: 1, location: "Banani, Dhaka", views: 198, featured: false, images: ["/images/products/canon-camera.jpg"], desc: "Canon EOS 2000D with kit lens, 12,400 shutter count. Includes 64GB card, battery, strap and bag. Perfect first DSLR for photography learners." },
  { title: "Vintage Leather Sofa (Brown)", price: 32000, condition: "used", cat: "Furniture", seller: 2, location: "Panchlaish, Chattogram", views: 87, featured: false, images: ["/images/products/leather-sofa.jpg"], desc: "Genuine leather 2-seater in rich brown. Some natural patina on the armrests which adds character. Very sturdy frame." },
  { title: "Kids Wooden Block Set + Puzzle Pack", price: 950, condition: "used", cat: "Kids & Toys", seller: 1, location: "Mirpur, Dhaka", views: 64, featured: false, images: ["/images/products/kids-blocks.jpg"], desc: "Educational wooden blocks and two jigsaw puzzles, all pieces complete. Wiped and sanitised. Ideal for ages 3-7." },
  { title: "Casio Scientific Calculator fx-991EX", price: 1350, condition: "new", cat: "Books", seller: 1, location: "Uttara, Dhaka", views: 121, featured: false, images: ["/images/products/calculator.jpg"], desc: "Brand new, still sealed Casio fx-991EX ClassWiz. Original box included. Purchased as a spare during exams." },
  { title: "Fujifilm Instant Camera Mini", price: 11500, condition: "like-new", cat: "Electronics", seller: 2, location: "Gulshan, Chattogram", views: 176, featured: false, images: ["/images/products/instax-camera.jpg"], desc: "Instant film camera in mint condition, used only twice at a wedding. Comes with strap. Film packs not included." },
  { title: "Leather Office Bag - Tan", price: 3400, condition: "used", cat: "Fashion", seller: 1, location: "Dhanmondi, Dhaka", views: 74, featured: false, images: ["/images/products/leather-bag.jpg"], desc: "Handcrafted tan leather office bag with laptop sleeve. One year of light use, looks better with age." },
  { title: "Pending: HP Laptop 15s (i5, 11th Gen)", price: 46000, condition: "used", cat: "Electronics", seller: 4, location: "Zindabazar, Sylhet", views: 0, featured: false, pending: true, images: ["/images/products/hp-laptop.jpg"], desc: "HP 15s with Intel i5 11th gen, 8GB RAM, 512GB SSD. Listed for admin review." },
];

async function main() {
  console.log("🌱 Seeding Bechedaw.com ...");
  await mongoose.connect(env.MONGODB_URI);

  // Clean marketplace collections (keep auth sessions out of the way)
  await Promise.all([
    Category.deleteMany({}),
    Listing.deleteMany({}),
    Order.deleteMany({}),
    Payment.deleteMany({}),
    Review.deleteMany({}),
    SellerApplication.deleteMany({}),
    Notification.deleteMany({}),
    User.deleteMany({ email: { $in: USERS.map((u) => u.email) } }),
  ]);

  /* --------------------------- categories -------------------------- */
  const categories = await Category.create(
    CATEGORIES.map((c, i) => ({ ...c, slug: slugify(c.name), isActive: true, order: i }))
  );
  const catId = (name: string) => String(categories.find((c) => c.name === name)!._id);

  /* ----------------------------- users ----------------------------- */
  const passwordHashes = new Map<string, string>();
  for (const u of USERS) passwordHashes.set(u.id, await hashPassword(u.password));

  const now = Date.now();
  await User.create(
    USERS.map((u, i) => ({
      _id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: true,
      image: u.image,
      phone: u.phone,
      address: u.address,
      role: u.role,
      sellerStatus: u.sellerStatus,
      businessName: u.businessName ?? "",
      businessDescription: u.businessDescription ?? "",
      isBanned: false,
      wishlist: [],
      createdAt: new Date(now - (USERS.length - i) * 864e5),
      updatedAt: new Date(),
    }))
  );

  // BetterAuth credential accounts (password lives in the `account` collection)
  const db = mongoose.connection.db!;
  await db.collection("account").deleteMany({ userId: { $in: USERS.map((u) => u.id) } });
  await db.collection("account").insertMany(
    USERS.map((u) => ({
      _id: randomUUID(),
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: passwordHashes.get(u.id),
      createdAt: new Date(now - 3600e3),
      updatedAt: new Date(now - 3600e3),
    })) as any[]
  );

  const sellerIds = USERS.filter((u) => u.role === "seller" && u.sellerStatus === "approved").map((u) => u.id);
  const pendingSeller = USERS.find((u) => u.sellerStatus === "pending")!;

  /* --------------------------- listings ---------------------------- */
  const listings: any[] = await Listing.create(
    LISTINGS.map((l, i) => ({
      title: l.title,
      description: l.desc,
      images: l.images,
      price: l.price,
      categoryId: catId(l.cat),
      condition: l.condition,
      location: l.location,
      sellerId: l.seller === 1 ? sellerIds[0] : sellerIds[1],
      status: l.pending ? "pending" : "approved",
      isFeatured: !!l.featured,
      views: l.views,
      createdAt: new Date(now - (LISTINGS.length - i) * 6 * 3600e3),
      updatedAt: new Date(now - (LISTINGS.length - i) * 6 * 3600e3),
    })) as any[]
  );

  /* --------------------- pending seller application ---------------- */
  await SellerApplication.create({
    userId: pendingSeller.id,
    businessName: pendingSeller.businessName,
    businessDescription: pendingSeller.businessDescription,
    phone: pendingSeller.phone,
    address: pendingSeller.address,
    nidOrDocument: "/images/about.jpg",
    status: "pending",
  });

  /* ------------------ orders / payments / reviews ------------------ */
  const buyer = USERS.find((u) => u.email === "buyer@bechedaw.com")!;
  const buyer2 = USERS.find((u) => u.email === "user2@bechedaw.com")!;
  const approvedListings = listings.filter((l) => l.status === "approved");

  const orderSeeds = [
    { listing: 0, status: "delivered", payment: "paid", daysAgo: 21, review: { rating: 5, comment: "Exactly as described, seller delivered within two days. Highly recommended!" } },
    { listing: 4, status: "delivered", payment: "paid", daysAgo: 15, review: { rating: 4, comment: "TV was packed carefully and works perfectly. Slight delay in shipping but the seller kept me updated." } },
    { listing: 7, status: "shipped", payment: "paid", daysAgo: 3, review: null },
    { listing: 2, status: "confirmed", payment: "paid", daysAgo: 1, review: null },
    { listing: 6, status: "pending", payment: "unpaid", daysAgo: 0, review: null },
    { listing: 1, status: "delivered", payment: "paid", daysAgo: 40, review: { rating: 5, comment: "Laptop arrived in pristine condition. Great experience overall." }, buyer2: true },
    { listing: 11, status: "cancelled", payment: "failed", daysAgo: 8, review: null, buyer2: true },
  ];

  for (const [i, s] of orderSeeds.entries()) {
    const listing = approvedListings[s.listing % approvedListings.length];
    const b = s.buyer2 ? buyer2 : buyer;
    const createdAt = new Date(now - s.daysAgo * 864e5);

    const order: any = await Order.create({
      buyerId: b.id,
      sellerId: String(listing.sellerId),
      listingId: listing._id,
      amount: listing.price,
      status: s.status,
      paymentStatus: s.payment,
      shippingAddress: {
        fullName: b.name,
        phone: b.phone,
        line1: i % 2 ? "House 12, Road 5" : "Flat 4B, House 21",
        city: b.address.split(",").pop()?.trim() ?? "Dhaka",
        postalCode: "1200",
        note: "Please call before delivery.",
      },
      timeline: [
        { status: "pending", at: createdAt, note: "Order created" },
        ...(s.payment === "paid"
          ? [{ status: "confirmed", at: new Date(createdAt.getTime() + 600e3), note: "Payment confirmed" }]
          : []),
        ...(s.status === "shipped" || s.status === "delivered"
          ? [{ status: "shipped", at: new Date(createdAt.getTime() + 864e5), note: "Seller marked as shipped" }]
          : []),
        ...(s.status === "delivered"
          ? [{ status: "delivered", at: new Date(createdAt.getTime() + 2 * 864e5), note: "Buyer confirmed delivery" }]
          : []),
        ...(s.status === "cancelled"
          ? [{ status: "cancelled", at: new Date(createdAt.getTime() + 3600e3), note: "Payment failed / cancelled" }]
          : []),
      ],
      createdAt,
      updatedAt: createdAt,
    } as any);

    if (s.payment === "paid") {
      await Payment.create({
        orderId: order._id,
        transactionId: `txn_seed_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
        amount: listing.price,
        currency: "BDT",
        method: i % 3 === 0 ? "mock" : "stripe",
        status: "paid",
        gatewayResponse: { seeded: true },
        paidAt: new Date(createdAt.getTime() + 600e3),
        createdAt,
      });
    } else {
      await Payment.create({
        orderId: order._id,
        transactionId: `txn_seed_${randomUUID().replace(/-/g, "").slice(0, 20)}`,
        amount: listing.price,
        method: "mock",
        status: s.payment === "failed" ? "failed" : "pending",
        gatewayResponse: { seeded: true },
        createdAt,
      });
    }

    if (s.review) {
      await Review.create({
        orderId: order._id,
        reviewerId: b.id,
        sellerId: String(listing.sellerId),
        listingId: listing._id,
        rating: s.review.rating,
        comment: s.review.comment,
        createdAt: new Date(createdAt.getTime() + 3 * 864e5),
      });
    }
  }

  /* -------------------------- wishlist ----------------------------- */
  await User.updateOne({ _id: buyer.id }, { wishlist: [listings[1]._id, listings[7]._id].map(String) });

  /* ------------------------ notifications -------------------------- */
  await Notification.create([
    { userId: sellerIds[0], type: "listing_approved", title: "Listing approved ✅", message: '"iPhone 13 Pro 256GB" is now live on the marketplace.', link: "/listings/" + listings[0]._id },
    { userId: buyer.id, type: "payment_success", title: "Payment successful 🎉", message: "Your payment was confirmed. The seller will ship your order soon.", link: "/dashboard/user/orders" },
    { userId: pendingSeller.id, type: "seller_application", title: "Application received", message: "Your seller application is waiting for admin review.", link: "/dashboard/user/become-seller" },
  ]);

  const [users, lst, ords, revs] = await Promise.all([
    User.countDocuments(),
    Listing.countDocuments(),
    Order.countDocuments(),
    Review.countDocuments(),
  ]);

  console.log(`
✅ Seed complete
   categories : ${categories.length}
   users      : ${users}
   listings   : ${lst}
   orders     : ${ords}
   reviews    : ${revs}

🔑 Test credentials
   Admin  : admin@bechedaw.com  / Admin123!
   Seller : seller@bechedaw.com / Seller123!
   Buyer  : buyer@bechedaw.com  / Buyer123!
   Pending seller : pending@bechedaw.com / Seller123!
`);

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
