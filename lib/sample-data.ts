import type { Claim } from "./types.ts";

const cafeReceipt = {
  number: "GLC-2041", date: "2026-12-20", total: 1200,
  items: [{ name: "Volunteer lunch boxes × 8", price: 960 }, { name: "Iced tea × 4", price: 240 }],
};

export const claims: readonly Claim[] = [
  {
    id: "CLM-101", volunteer: "Aditi Rao", category: "Stationery", merchant: "Metro Office Supplies",
    description: "Sign-in sheets, markers and labels for the registration desk.",
    claimed: 500, expenseDate: "2026-12-18", submitted: "2026-12-19",
    receipt: { number: "MOS-1001", date: "2026-12-18", total: 500,
      items: [{ name: "A4 paper pack", price: 260 }, { name: "Permanent markers", price: 140 }, { name: "Name labels", price: 100 }] },
  },
  {
    id: "CLM-102", volunteer: "Rahul Sharma", category: "Food", merchant: "Green Leaf Cafe",
    description: "Lunch and drinks for the volunteer team during venue setup.",
    claimed: 1200, expenseDate: "2026-12-20", submitted: "2026-12-21", receipt: cafeReceipt,
  },
  {
    id: "CLM-103", volunteer: "Priya Nair", category: "Travel", merchant: "City Cabs",
    description: "Cab fare for transporting registration materials to the venue.",
    claimed: 850, expenseDate: null, submitted: "2026-12-22",
    receipt: { number: "CC-204", date: null, total: 850,
      items: [{ name: "City cab trip", price: 780 }, { name: "Pickup surcharge", price: 70 }] },
  },
  {
    id: "CLM-104", volunteer: "Arjun Kumar", category: "Equipment", merchant: "Tech Mart",
    description: "HDMI adapter and extension board for the presentation area.",
    claimed: 2000, expenseDate: "2026-12-21", submitted: "2026-12-22",
    receipt: { number: "TM-301", date: "2026-12-21", total: 1750,
      items: [{ name: "HDMI adapter", price: 950 }, { name: "Extension board", price: 800 }] },
  },
  {
    id: "CLM-105", volunteer: "Meera Das", category: "Food", merchant: "Green Leaf Cafe",
    description: "Lunch boxes and iced tea for the venue setup crew.",
    claimed: 1200, expenseDate: "2026-12-20", submitted: "2026-12-23", receipt: cafeReceipt,
  },
  {
    id: "CLM-106", volunteer: "Kabir Shah", category: "Printing", merchant: "QuickPrint",
    description: "Printed event schedules and wayfinding posters for the venue.",
    claimed: 650, expenseDate: "2026-12-22", submitted: "2026-12-23",
    receipt: { number: "QP-550", date: "2026-12-22", total: 650,
      items: [{ name: "Event schedules × 50", price: 350 }, { name: "A3 posters × 6", price: 300 }] },
  },
  {
    id: "CLM-107", volunteer: "Neha Iyer", category: "Accommodation", merchant: "City Stay",
    description: "One night of accommodation for an out-of-town volunteer.",
    claimed: 1800, expenseDate: "2026-12-23", submitted: "2026-12-24", receipt: null,
  },
  {
    id: "CLM-108", volunteer: "Dev Malhotra", category: "Food", merchant: "Sunrise Kitchen",
    description: "Breakfast packs and coffee for volunteers on the closing day.",
    claimed: 1500, expenseDate: "2026-12-24", submitted: "2026-12-25",
    receipt: { number: "SK-200", date: "2026-12-24", total: 1350,
      items: [{ name: "Breakfast packs × 10", price: 1000 }, { name: "Coffee flask", price: 280 }], tax: 70 },
  },
];
