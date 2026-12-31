import {
  Activity,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Cable,
  Car,
  Clapperboard,
  Cloud,
  Code2,
  Coffee,
  CreditCard,
  Dog,
  Droplets,
  Dumbbell,
  Film,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  HeartPulse,
  Home,
  KeyRound,
  Landmark,
  Laptop,
  Lightbulb,
  Monitor,
  Music,
  Package,
  ParkingCircle,
  PawPrint,
  Phone,
  PiggyBank,
  Pill,
  Plane,
  Play,
  Receipt,
  Repeat,
  Server,
  Shield,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Stethoscope,
  Store,
  Tag,
  Ticket,
  TrainFront,
  TrendingUp,
  Tv,
  Utensils,
  Wallet,
  Watch,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { BudgeterLabelColor } from "./types";

export interface BudgetIconOption {
  key: string;
  label: string;
  group: string;
  keywords: string[];
  Icon: LucideIcon;
}

export const ICON_CATALOG: readonly BudgetIconOption[] = [
  // Streaming & Media
  { key: "Tv", label: "TV / Streaming", group: "Streaming & Media", keywords: ["youtube", "netflix", "video", "stream"], Icon: Tv },
  { key: "Play", label: "Play", group: "Streaming & Media", keywords: ["youtube", "video", "media"], Icon: Play },
  { key: "Music", label: "Music", group: "Streaming & Media", keywords: ["spotify", "apple music", "audio"], Icon: Music },
  { key: "Film", label: "Movies", group: "Streaming & Media", keywords: ["cinema", "disney", "hbo"], Icon: Film },
  { key: "Clapperboard", label: "Entertainment", group: "Streaming & Media", keywords: ["movie", "show", "series"], Icon: Clapperboard },
  { key: "Headphones", label: "Audio", group: "Streaming & Media", keywords: ["podcast", "audible", "music"], Icon: Headphones },
  { key: "Gamepad2", label: "Gaming", group: "Streaming & Media", keywords: ["steam", "ps5", "xbox", "nintendo", "game"], Icon: Gamepad2 },
  { key: "Ticket", label: "Tickets", group: "Streaming & Media", keywords: ["concert", "event", "cinema"], Icon: Ticket },
  // Food & Lifestyle
  { key: "Utensils", label: "Food & Dining", group: "Food & Lifestyle", keywords: ["restaurant", "meal", "lunch", "dinner"], Icon: Utensils },
  { key: "Coffee", label: "Coffee", group: "Food & Lifestyle", keywords: ["cafe", "starbucks", "drink", "boba"], Icon: Coffee },
  { key: "ShoppingCart", label: "Groceries", group: "Food & Lifestyle", keywords: ["market", "supermarket", "food"], Icon: ShoppingCart },
  { key: "Store", label: "Convenience Store", group: "Food & Lifestyle", keywords: ["shop", "7-eleven", "retail"], Icon: Store },
  { key: "Gift", label: "Gifts", group: "Food & Lifestyle", keywords: ["birthday", "present", "holiday"], Icon: Gift },
  { key: "PawPrint", label: "Pets", group: "Food & Lifestyle", keywords: ["cat", "dog", "vet"], Icon: PawPrint },
  { key: "Dog", label: "Pet Care", group: "Food & Lifestyle", keywords: ["dog", "food", "vet"], Icon: Dog },
  { key: "Heart", label: "Personal", group: "Food & Lifestyle", keywords: ["love", "family", "date"], Icon: Heart },
  // Bills & Housing
  { key: "Home", label: "Housing", group: "Bills & Housing", keywords: ["rent", "mortgage", "condo", "house"], Icon: Home },
  { key: "Building2", label: "Condo / HOA", group: "Bills & Housing", keywords: ["apartment", "dues", "building"], Icon: Building2 },
  { key: "Zap", label: "Electricity", group: "Bills & Housing", keywords: ["power", "meralco", "bill", "utility"], Icon: Zap },
  { key: "Droplets", label: "Water", group: "Bills & Housing", keywords: ["water", "maynilad", "utility"], Icon: Droplets },
  { key: "Flame", label: "Gas / Cooking", group: "Bills & Housing", keywords: ["lpg", "heating", "utility"], Icon: Flame },
  { key: "Wifi", label: "Internet / WiFi", group: "Bills & Housing", keywords: ["pldt", "globe", "converge", "fiber"], Icon: Wifi },
  { key: "Phone", label: "Mobile Plan", group: "Bills & Housing", keywords: ["sim", "load", "globe", "smart"], Icon: Phone },
  { key: "Lightbulb", label: "Utilities", group: "Bills & Housing", keywords: ["electric", "idea", "power"], Icon: Lightbulb },
  { key: "KeyRound", label: "Rent / Keys", group: "Bills & Housing", keywords: ["lease", "deposit", "house"], Icon: KeyRound },
  { key: "Wrench", label: "Maintenance", group: "Bills & Housing", keywords: ["repair", "tools", "fix"], Icon: Wrench },
  { key: "Receipt", label: "Bills", group: "Bills & Housing", keywords: ["invoice", "payment", "tax"], Icon: Receipt },
  // Transport & Travel
  { key: "Car", label: "Car / Grab", group: "Transport & Travel", keywords: ["taxi", "ride", "commute", "auto"], Icon: Car },
  { key: "Fuel", label: "Fuel / Gas", group: "Transport & Travel", keywords: ["petrol", "diesel", "shell"], Icon: Fuel },
  { key: "Bus", label: "Bus / Commute", group: "Transport & Travel", keywords: ["transit", "jeep", "fare"], Icon: Bus },
  { key: "TrainFront", label: "Train / Rail", group: "Transport & Travel", keywords: ["mrt", "lrt", "subway"], Icon: TrainFront },
  { key: "Plane", label: "Flights / Travel", group: "Transport & Travel", keywords: ["trip", "vacation", "hotel"], Icon: Plane },
  { key: "ParkingCircle", label: "Parking / Toll", group: "Transport & Travel", keywords: ["toll", "rfid", "garage"], Icon: ParkingCircle },
  // Work & Income
  { key: "Briefcase", label: "Salary", group: "Work & Income", keywords: ["payday", "payroll", "job", "work"], Icon: Briefcase },
  { key: "Banknote", label: "Cash Income", group: "Work & Income", keywords: ["money", "allowance", "cash"], Icon: Banknote },
  { key: "TrendingUp", label: "Investments", group: "Work & Income", keywords: ["stocks", "dividends", "crypto", "profit"], Icon: TrendingUp },
  { key: "PiggyBank", label: "Savings", group: "Work & Income", keywords: ["save", "emergency fund", "bank"], Icon: PiggyBank },
  { key: "Landmark", label: "Bank / Transfer", group: "Work & Income", keywords: ["bpi", "bdo", "gcash", "maya"], Icon: Landmark },
  { key: "Wallet", label: "Wallet", group: "Work & Income", keywords: ["balance", "cash", "fund"], Icon: Wallet },
  { key: "CreditCard", label: "Credit Card", group: "Work & Income", keywords: ["card", "installment", "bill"], Icon: CreditCard },
  { key: "BookOpen", label: "Books", group: "Work & Income", keywords: ["kindle", "reading", "course"], Icon: BookOpen },
  { key: "GraduationCap", label: "Education", group: "Work & Income", keywords: ["tuition", "school", "learning"], Icon: GraduationCap },
  // Shopping & Tech
  { key: "ShoppingBag", label: "Shopping", group: "Shopping & Tech", keywords: ["lazada", "shopee", "amazon", "buy"], Icon: ShoppingBag },
  { key: "Shirt", label: "Clothing", group: "Shopping & Tech", keywords: ["apparel", "fashion", "shoes"], Icon: Shirt },
  { key: "Watch", label: "Accessories", group: "Shopping & Tech", keywords: ["watch", "gadget", "gear"], Icon: Watch },
  { key: "Package", label: "Deliveries", group: "Shopping & Tech", keywords: ["parcel", "shipping", "order"], Icon: Package },
  { key: "Laptop", label: "Freelance / Tech", group: "Shopping & Tech", keywords: ["computer", "software", "macbook"], Icon: Laptop },
  { key: "Smartphone", label: "Phone / App", group: "Shopping & Tech", keywords: ["iphone", "android", "app store"], Icon: Smartphone },
  { key: "Monitor", label: "Workspace", group: "Shopping & Tech", keywords: ["desk", "setup", "display"], Icon: Monitor },
  { key: "Cloud", label: "Cloud Storage", group: "Shopping & Tech", keywords: ["icloud", "google drive", "dropbox", "aws"], Icon: Cloud },
  { key: "Server", label: "Hosting / VPS", group: "Shopping & Tech", keywords: ["vercel", "domain", "server", "supabase"], Icon: Server },
  { key: "Code2", label: "Dev Tools", group: "Shopping & Tech", keywords: ["github", "copilot", "openai", "cursor", "api"], Icon: Code2 },
  { key: "Cable", label: "Hardware", group: "Shopping & Tech", keywords: ["cable", "electronics", "charger"], Icon: Cable },
  { key: "Globe", label: "Web / Domain", group: "Shopping & Tech", keywords: ["website", "vpn", "domain"], Icon: Globe },
  // Health & Finance
  { key: "HeartPulse", label: "Health", group: "Health & Finance", keywords: ["medical", "hospital", "checkup"], Icon: HeartPulse },
  { key: "Dumbbell", label: "Gym / Fitness", group: "Health & Finance", keywords: ["workout", "sport", "membership"], Icon: Dumbbell },
  { key: "Activity", label: "Wellness", group: "Health & Finance", keywords: ["running", "tracker", "health"], Icon: Activity },
  { key: "Pill", label: "Pharmacy", group: "Health & Finance", keywords: ["medicine", "vitamins", "drugstore"], Icon: Pill },
  { key: "Stethoscope", label: "Doctor / Clinic", group: "Health & Finance", keywords: ["clinic", "dental", "checkup"], Icon: Stethoscope },
  { key: "Shield", label: "Insurance", group: "Health & Finance", keywords: ["life", "health", "warranty", "security"], Icon: Shield },
  // General
  { key: "Tag", label: "Tag", group: "General", keywords: ["label", "category", "other"], Icon: Tag },
  { key: "Repeat", label: "Subscription", group: "General", keywords: ["recurring", "monthly", "plan"], Icon: Repeat },
  { key: "Sparkles", label: "AI / Premium", group: "General", keywords: ["gemini", "chatgpt", "claude", "plus", "pro"], Icon: Sparkles },
  { key: "Star", label: "Favorite", group: "General", keywords: ["star", "vip", "membership"], Icon: Star },
];

export const ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  ICON_CATALOG.map((item) => [item.key, item.Icon])
);

export const LABEL_COLOR_TOKENS: Record<
  BudgeterLabelColor,
  { name: string; cssVar: string; softBg: string }
> = {
  emerald: { name: "Emerald", cssVar: "var(--sp-emerald)", softBg: "rgb(36 212 128 / 14%)" },
  blue: { name: "Blue", cssVar: "var(--sp-blue)", softBg: "rgb(44 78 255 / 16%)" },
  violet: { name: "Violet", cssVar: "var(--sp-violet)", softBg: "rgb(171 155 242 / 16%)" },
  orange: { name: "Orange", cssVar: "var(--sp-orange)", softBg: "rgb(255 92 1 / 14%)" },
  yellow: { name: "Yellow", cssVar: "var(--sp-yellow)", softBg: "rgb(255 217 45 / 14%)" },
  rose: { name: "Rose", cssVar: "var(--color-error)", softBg: "rgb(244 63 94 / 14%)" },
  neutral: { name: "Neutral", cssVar: "var(--color-text-secondary)", softBg: "var(--color-primary-tint)" },
};

export const LABEL_COLOR_KEYS: BudgeterLabelColor[] = [
  "violet",
  "emerald",
  "blue",
  "orange",
  "yellow",
  "rose",
  "neutral",
];

export function searchIcons(query: string): BudgetIconOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...ICON_CATALOG];
  return ICON_CATALOG.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.key.toLowerCase().includes(q) ||
      item.group.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q))
  );
}

export function BudgetIcon({
  name,
  size = 16,
  className,
}: {
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const IconComp = (name && ICON_MAP[name]) || Tag;
  return <IconComp size={size} className={className} />;
}
