import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  FaqCategory,
  FileVisibility,
  PrismaClient,
  QuantityModel,
  RecurrenceFrequency,
} from "../src/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to run prisma/seed.ts");
}

const adapter = new PrismaPg({ connectionString: databaseUrl });
const prisma = new PrismaClient({ adapter });

const SEED_IDS = {
  assetServiceCat: "10000000-0000-4000-8000-000000000001",
  assetServiceHomeClean: "10000000-0000-4000-8000-000000000002",
  assetProductCatDairy: "10000000-0000-4000-8000-000000000003",
  assetProductMilk: "10000000-0000-4000-8000-000000000004",
  assetProductRice: "10000000-0000-4000-8000-000000000005",
  assetBannerWelcome: "10000000-0000-4000-8000-000000000006",
  serviceCatHomeCare: "20000000-0000-4000-8000-000000000001",
  serviceDeepClean: "20000000-0000-4000-8000-000000000002",
  productCatDailyNeeds: "30000000-0000-4000-8000-000000000001",
  productMilk: "30000000-0000-4000-8000-000000000002",
  productRice: "30000000-0000-4000-8000-000000000003",
  bannerWelcome: "40000000-0000-4000-8000-000000000001",
  faqBooking: "50000000-0000-4000-8000-000000000001",
  faqDelivery: "50000000-0000-4000-8000-000000000002",
  faqRecurring: "50000000-0000-4000-8000-000000000003",
} as const;

async function main(): Promise<void> {
  // 1. Singleton Support Configuration
  await prisma.supportConfiguration.upsert({
    where: { singletonKey: "GLOBAL" },
    update: {
      phoneNumber: "+914220000000",
      whatsappNumber: "+919000000000",
      supportHours: "Mon - Sun, 7:00 AM - 9:00 PM IST",
    },
    create: {
      singletonKey: "GLOBAL",
      phoneNumber: "+914220000000",
      whatsappNumber: "+919000000000",
      supportHours: "Mon - Sun, 7:00 AM - 9:00 PM IST",
    },
  });

  // 2. Public FileAssets
  const publicAssets = [
    {
      id: SEED_IDS.assetServiceCat,
      storageKey: "categories/home-care.jpg",
      originalFilename: "home-care.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 42000,
      width: 800,
      height: 600,
    },
    {
      id: SEED_IDS.assetServiceHomeClean,
      storageKey: "services/home-deep-cleaning.jpg",
      originalFilename: "home-deep-cleaning.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 64000,
      width: 1200,
      height: 800,
    },
    {
      id: SEED_IDS.assetProductCatDairy,
      storageKey: "categories/daily-needs.jpg",
      originalFilename: "daily-needs.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 38000,
      width: 800,
      height: 600,
    },
    {
      id: SEED_IDS.assetProductMilk,
      storageKey: "products/fresh-milk.jpg",
      originalFilename: "fresh-milk.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 48000,
      width: 800,
      height: 800,
    },
    {
      id: SEED_IDS.assetProductRice,
      storageKey: "products/ponni-rice.jpg",
      originalFilename: "ponni-rice.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 52000,
      width: 800,
      height: 800,
    },
    {
      id: SEED_IDS.assetBannerWelcome,
      storageKey: "banners/welcome-coimbatore.jpg",
      originalFilename: "welcome-coimbatore.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 85000,
      width: 1600,
      height: 700,
    },
  ];

  for (const asset of publicAssets) {
    await prisma.fileAsset.upsert({
      where: { id: asset.id },
      update: {
        originalFilename: asset.originalFilename,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        width: asset.width,
        height: asset.height,
        visibility: FileVisibility.PUBLIC,
      },
      create: {
        ...asset,
        visibility: FileVisibility.PUBLIC,
      },
    });
  }

  // 3. Service Category & Service
  await prisma.serviceCategory.upsert({
    where: { id: SEED_IDS.serviceCatHomeCare },
    update: {
      name: "Home Care & Assistance",
      description: "Trusted home maintenance and personal assistance in Coimbatore.",
      icon: "home_repair_service",
      imageAssetId: SEED_IDS.assetServiceCat,
      displayOrder: 1,
      isActive: true,
    },
    create: {
      id: SEED_IDS.serviceCatHomeCare,
      name: "Home Care & Assistance",
      description: "Trusted home maintenance and personal assistance in Coimbatore.",
      icon: "home_repair_service",
      imageAssetId: SEED_IDS.assetServiceCat,
      displayOrder: 1,
      isActive: true,
    },
  });

  await prisma.service.upsert({
    where: { id: SEED_IDS.serviceDeepClean },
    update: {
      categoryId: SEED_IDS.serviceCatHomeCare,
      name: "Home Deep Cleaning",
      description:
        "Comprehensive room-by-room home cleaning. Delivery and external consumables are additional and coordinated separately.",
      serviceCharge: "1499.00",
      estimatedDuration: "3-4 hours",
      inclusions: ["Floor scrubbing", "Kitchen degreasing", "Bathroom sanitization"],
      requirements: "Water and electricity access required at the premises.",
      isFeatured: true,
      isActive: true,
    },
    create: {
      id: SEED_IDS.serviceDeepClean,
      categoryId: SEED_IDS.serviceCatHomeCare,
      name: "Home Deep Cleaning",
      description:
        "Comprehensive room-by-room home cleaning. Delivery and external consumables are additional and coordinated separately.",
      serviceCharge: "1499.00",
      estimatedDuration: "3-4 hours",
      inclusions: ["Floor scrubbing", "Kitchen degreasing", "Bathroom sanitization"],
      requirements: "Water and electricity access required at the premises.",
      isFeatured: true,
      isActive: true,
    },
  });

  await prisma.serviceImage.upsert({
    where: {
      serviceId_fileAssetId: {
        serviceId: SEED_IDS.serviceDeepClean,
        fileAssetId: SEED_IDS.assetServiceHomeClean,
      },
    },
    update: { displayOrder: 1 },
    create: {
      serviceId: SEED_IDS.serviceDeepClean,
      fileAssetId: SEED_IDS.assetServiceHomeClean,
      displayOrder: 1,
    },
  });

  // 4. Product Category & Products (Perishable + Recurring & Non-Perishable)
  await prisma.productCategory.upsert({
    where: { id: SEED_IDS.productCatDailyNeeds },
    update: {
      name: "Daily Fresh & Groceries",
      description: "Fresh milk and household staples delivered to your doorstep.",
      imageAssetId: SEED_IDS.assetProductCatDairy,
      displayOrder: 1,
      isActive: true,
    },
    create: {
      id: SEED_IDS.productCatDailyNeeds,
      name: "Daily Fresh & Groceries",
      description: "Fresh milk and household staples delivered to your doorstep.",
      imageAssetId: SEED_IDS.assetProductCatDairy,
      displayOrder: 1,
      isActive: true,
    },
  });

  await prisma.product.upsert({
    where: { id: SEED_IDS.productMilk },
    update: {
      categoryId: SEED_IDS.productCatDailyNeeds,
      name: "Farm Fresh Cow Milk",
      description: "Pure farm-fresh cow milk delivered in sealed 500 ml packs.",
      price: "34.00",
      unit: "500 ml pack",
      quantityModel: QuantityModel.FIXED,
      quantityIncrement: "1.000",
      minimumQuantity: "1.000",
      maximumQuantity: "10.000",
      isPerishable: true,
      recurringEnabled: true,
      recurrenceOptions: [RecurrenceFrequency.DAILY, RecurrenceFrequency.WEEKLY],
      isAvailable: true,
      isActive: true,
    },
    create: {
      id: SEED_IDS.productMilk,
      categoryId: SEED_IDS.productCatDailyNeeds,
      name: "Farm Fresh Cow Milk",
      description: "Pure farm-fresh cow milk delivered in sealed 500 ml packs.",
      price: "34.00",
      unit: "500 ml pack",
      quantityModel: QuantityModel.FIXED,
      quantityIncrement: "1.000",
      minimumQuantity: "1.000",
      maximumQuantity: "10.000",
      isPerishable: true,
      recurringEnabled: true,
      recurrenceOptions: [RecurrenceFrequency.DAILY, RecurrenceFrequency.WEEKLY],
      isAvailable: true,
      isActive: true,
    },
  });

  await prisma.productImage.upsert({
    where: {
      productId_fileAssetId: {
        productId: SEED_IDS.productMilk,
        fileAssetId: SEED_IDS.assetProductMilk,
      },
    },
    update: { displayOrder: 1 },
    create: {
      productId: SEED_IDS.productMilk,
      fileAssetId: SEED_IDS.assetProductMilk,
      displayOrder: 1,
    },
  });

  await prisma.product.upsert({
    where: { id: SEED_IDS.productRice },
    update: {
      categoryId: SEED_IDS.productCatDailyNeeds,
      name: "Aged Ponni Raw Rice",
      description: "Premium aged Ponni rice available in weight increments.",
      price: "68.00",
      unit: "kg",
      quantityModel: QuantityModel.WEIGHT_VOLUME,
      quantityIncrement: "0.500",
      minimumQuantity: "1.000",
      maximumQuantity: "25.000",
      isPerishable: false,
      recurringEnabled: true,
      recurrenceOptions: [RecurrenceFrequency.MONTHLY],
      isAvailable: true,
      isActive: true,
    },
    create: {
      id: SEED_IDS.productRice,
      categoryId: SEED_IDS.productCatDailyNeeds,
      name: "Aged Ponni Raw Rice",
      description: "Premium aged Ponni rice available in weight increments.",
      price: "68.00",
      unit: "kg",
      quantityModel: QuantityModel.WEIGHT_VOLUME,
      quantityIncrement: "0.500",
      minimumQuantity: "1.000",
      maximumQuantity: "25.000",
      isPerishable: false,
      recurringEnabled: true,
      recurrenceOptions: [RecurrenceFrequency.MONTHLY],
      isAvailable: true,
      isActive: true,
    },
  });

  await prisma.productImage.upsert({
    where: {
      productId_fileAssetId: {
        productId: SEED_IDS.productRice,
        fileAssetId: SEED_IDS.assetProductRice,
      },
    },
    update: { displayOrder: 1 },
    create: {
      productId: SEED_IDS.productRice,
      fileAssetId: SEED_IDS.assetProductRice,
      displayOrder: 1,
    },
  });

  // 5. Promotional Banner
  await prisma.promotionalBanner.upsert({
    where: { id: SEED_IDS.bannerWelcome },
    update: {
      title: "Reliable Home Services in Coimbatore",
      description: "Book trusted assistance and daily essentials with ease.",
      imageAssetId: SEED_IDS.assetBannerWelcome,
      ctaLabel: "Explore Services",
      serviceCategoryId: SEED_IDS.serviceCatHomeCare,
      displayOrder: 1,
      isActive: true,
    },
    create: {
      id: SEED_IDS.bannerWelcome,
      title: "Reliable Home Services in Coimbatore",
      description: "Book trusted assistance and daily essentials with ease.",
      imageAssetId: SEED_IDS.assetBannerWelcome,
      ctaLabel: "Explore Services",
      serviceCategoryId: SEED_IDS.serviceCatHomeCare,
      displayOrder: 1,
      isActive: true,
    },
  });

  // 6. FAQs
  const faqs = [
    {
      id: SEED_IDS.faqBooking,
      category: FaqCategory.SERVICE_BOOKINGS,
      question: "How are service bookings confirmed?",
      answer:
        "Once you submit a booking, our ZetaAssist team calls you to confirm requirements and finalize scheduling.",
      displayOrder: 1,
    },
    {
      id: SEED_IDS.faqDelivery,
      category: FaqCategory.DELIVERY,
      question: "What is the cutoff time for perishable products?",
      answer:
        "Orders placed at or after 8:30 PM IST for perishable items are scheduled for the next eligible delivery date.",
      displayOrder: 1,
    },
    {
      id: SEED_IDS.faqRecurring,
      category: FaqCategory.RECURRING_ORDERS,
      question: "Can I pause or resume my recurring order?",
      answer:
        "Yes. You can pause an active recurring schedule or resume a paused schedule anytime from your account.",
      displayOrder: 1,
    },
  ];

  for (const faq of faqs) {
    await prisma.fAQ.upsert({
      where: { id: faq.id },
      update: {
        category: faq.category,
        question: faq.question,
        answer: faq.answer,
        displayOrder: faq.displayOrder,
        isActive: true,
      },
      create: {
        ...faq,
        isActive: true,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error("Failed to seed database:", error);
    await prisma.$disconnect();
    process.exit(1);
  });
