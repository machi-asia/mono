import { describe, it, expect, beforeEach } from "vitest";
import {
  ROLE_IMAGE_MAX_SIZE_KB,
  ROLE_STORAGE_LIMIT_BYTES,
  ROLE_STORAGE_LIMIT_ITEMS,
  ROLE_QUOTAS,
  USAGE_METRICS_REGISTRY,
  registerUsageMetric,
  getMetricDefinition,
  listRegisteredMetrics,
  getRoleQuotaForMetric,
  isRoleAtLeast,
  recordAndCheckUsage,
  getUserUsageStatus,
  getUserUsageSummary,
  listAllUserUsages,
  adminManageUserUsage,
  getRoseUsage,
  checkAndIncrementRoseUsage,
  calculateRoseTurnCost,
  ROSE_PHOTO_USAGE_MULTIPLIER,
  ROSE_MAX_IMAGES_PER_MESSAGE,
  resetFallbackUsageLedger,
} from "../usages";

describe("database usages module", () => {
  beforeEach(() => {
    resetFallbackUsageLedger();
  });

  it("defines accurate image size constraints per role", () => {
    expect(ROLE_IMAGE_MAX_SIZE_KB.guest).toBe(1024);
    expect(ROLE_IMAGE_MAX_SIZE_KB.member).toBe(5 * 1024);
    expect(ROLE_IMAGE_MAX_SIZE_KB.pro).toBe(10 * 1024);
    expect(ROLE_IMAGE_MAX_SIZE_KB.admin).toBe(Infinity);
  });

  it("defines accurate storage limit bytes and stored-item limits per role", () => {
    expect(ROLE_STORAGE_LIMIT_BYTES.guest).toBe(1 * 1024 * 1024);
    expect(ROLE_STORAGE_LIMIT_BYTES.member).toBe(5 * 1024 * 1024);
    expect(ROLE_STORAGE_LIMIT_BYTES.pro).toBe(1024 * 1024 * 1024);
    expect(ROLE_STORAGE_LIMIT_ITEMS.guest).toBe(5);
    expect(ROLE_STORAGE_LIMIT_ITEMS.member).toBe(25);
    expect(ROLE_STORAGE_LIMIT_ITEMS.pro).toBe(500);
    expect(ROLE_STORAGE_LIMIT_ITEMS.admin).toBe(Infinity);
    for (const role of ["guest", "member", "pro", "admin"] as const) {
      expect(ROLE_QUOTAS[role].storage_bytes.daily).toBe(ROLE_QUOTAS[role].storage_bytes.monthly);
    }
  });

  it("defines role quotas for all roles and metrics", () => {
    const roles = ["guest", "member", "pro", "admin"] as const;
    const metrics = ["requests", "ai_tokens", "turns", "storage_bytes"] as const;

    for (const role of roles) {
      for (const metric of metrics) {
        expect(ROLE_QUOTAS[role][metric]).toBeDefined();
        expect(ROLE_QUOTAS[role][metric].daily).toBeGreaterThan(0);
        expect(ROLE_QUOTAS[role][metric].monthly).toBeGreaterThan(0);
      }
    }
  });

  it("exports recordAndCheckUsage and getUserUsageSummary functions", () => {
    expect(typeof recordAndCheckUsage).toBe("function");
    expect(typeof getUserUsageStatus).toBe("function");
    expect(typeof getUserUsageSummary).toBe("function");
    expect(typeof getRoseUsage).toBe("function");
    expect(typeof checkAndIncrementRoseUsage).toBe("function");
  });

  it("calculates 4x Rose turn cost per photo and blocks when remaining turns < cost", async () => {
    expect(ROSE_PHOTO_USAGE_MULTIPLIER).toBe(4);
    expect(ROSE_MAX_IMAGES_PER_MESSAGE).toBe(4);
    expect(calculateRoseTurnCost(0)).toBe(1);
    expect(calculateRoseTurnCost(1)).toBe(4);
    expect(calculateRoseTurnCost(2)).toBe(8);

    const mockClient = {
      rpc: async () => ({ data: null, error: { message: "offline" } }),
    } as any;

    const r1 = await checkAndIncrementRoseUsage("photo-guest-1", ["guest"], mockClient, 4);
    expect(r1.allowed).toBe(true);
    expect(r1.dailyCount).toBe(4);

    // 3 * 4 = 12 <= 15
    await checkAndIncrementRoseUsage("photo-guest-1", ["guest"], mockClient, 4);
    const r3 = await checkAndIncrementRoseUsage("photo-guest-1", ["guest"], mockClient, 4);
    expect(r3.allowed).toBe(true);
    expect(r3.dailyCount).toBe(12);

    // 12 + 4 = 16 > 15 guest daily limit — must be blocked without incrementing
    const r4 = await checkAndIncrementRoseUsage("photo-guest-1", ["guest"], mockClient, 4);
    expect(r4.allowed).toBe(false);
    expect(r4.dailyCount).toBe(12);
    expect(r4.exceededType).toBe("daily");
  });

  it("enforces strict quota lock when daily limit is exceeded in fallback ledger", async () => {
    const mockClient = {
      rpc: async () => ({ data: null, error: { message: "offline" } }),
    } as any;

    const r1 = await recordAndCheckUsage({
      userId: "guest-ip-1.2.3.4",
      app: "rose",
      metric: "turns",
      amount: 1,
      role: "guest",
      dailyLimitOverride: 2,
      monthlyLimitOverride: 10,
      clientOverride: mockClient,
    });
    expect(r1.allowed).toBe(true);
    expect(r1.dailyCount).toBe(1);
    expect(r1.remaining).toBe(1);

    const r2 = await recordAndCheckUsage({
      userId: "guest-ip-1.2.3.4",
      app: "rose",
      metric: "turns",
      amount: 1,
      role: "guest",
      dailyLimitOverride: 2,
      monthlyLimitOverride: 10,
      clientOverride: mockClient,
    });
    expect(r2.allowed).toBe(true);
    expect(r2.dailyCount).toBe(2);
    expect(r2.remaining).toBe(0);

    // 3rd call must be locked!
    const r3 = await recordAndCheckUsage({
      userId: "guest-ip-1.2.3.4",
      app: "rose",
      metric: "turns",
      amount: 1,
      role: "guest",
      dailyLimitOverride: 2,
      monthlyLimitOverride: 10,
      clientOverride: mockClient,
    });
    expect(r3.allowed).toBe(false);
    expect(r3.exceededType).toBe("daily");
    expect(r3.remaining).toBe(0);
  });

  it("supports dynamic metric registration and custom component metric tracking", async () => {
    expect(listRegisteredMetrics().length).toBeGreaterThanOrEqual(6);
    expect(USAGE_METRICS_REGISTRY.has("blueprint_exports")).toBe(true);

    registerUsageMetric({
      metric: "arena_spawns",
      label: "Arena Boss Spawns",
      unit: "spawns",
      defaultApp: "hells-forge",
      minRole: "member",
      quotas: {
        guest: { daily: 0, monthly: 0 },
        member: { daily: 3, monthly: 30 },
        pro: { daily: 50, monthly: 500 },
        admin: { daily: 10_000, monthly: 100_000 },
      },
    });

    const def = getMetricDefinition("arena_spawns");
    expect(def.label).toBe("Arena Boss Spawns");
    expect(getRoleQuotaForMetric("member", "arena_spawns").daily).toBe(3);

    // Guest is blocked by minRole: "member"
    const guestAttempt = await recordAndCheckUsage({
      userId: "guest-user",
      metric: "arena_spawns",
      role: "guest",
      amount: 1,
    });
    expect(guestAttempt.allowed).toBe(false);
    expect(guestAttempt.exceededType).toBe("role");

    // Member is allowed up to 3 times
    const memberAttempt = await recordAndCheckUsage({
      userId: "member-user",
      metric: "arena_spawns",
      role: "member",
      amount: 2,
    });
    expect(memberAttempt.allowed).toBe(true);
    expect(memberAttempt.dailyCount).toBe(2);
    expect(memberAttempt.remaining).toBe(1);

    // Unregistered ad-hoc metric also synthesizes defaults cleanly
    const adHocDef = getMetricDefinition("custom_widget_clicks");
    expect(adHocDef.label).toBe("Custom Widget Clicks");
    expect(adHocDef.quotas.member.daily).toBeGreaterThan(0);
    expect(isRoleAtLeast("pro", "member")).toBe(true);
    expect(isRoleAtLeast("guest", "member")).toBe(false);
  });

  it("rejects negative usage increments so users can never decrement or reset usage", async () => {
    await expect(
      recordAndCheckUsage({
        userId: "malicious-user",
        metric: "turns",
        amount: -10,
        role: "member",
      })
    ).rejects.toThrow(/Invalid negative usage increment/);
  });

  it("allows admins to list, reset, and override quota limits for users", async () => {
    await recordAndCheckUsage({
      userId: "quota-target-user",
      app: "rose",
      metric: "turns",
      amount: 5,
      role: "member",
    });

    const records = await listAllUserUsages({ app: "rose" });
    expect(records.length).toBeGreaterThanOrEqual(2);

    const setRes = await adminManageUserUsage({
      userId: "quota-target-user",
      app: "rose",
      metric: "turns",
      action: "set_limits",
      dailyLimit: 500,
      monthlyLimit: 5000,
    });
    expect(setRes.success).toBe(true);
    expect(setRes.dailyLimit).toBe(500);
    expect(setRes.monthlyLimit).toBe(5000);

    const checkAfterOverride = await getUserUsageStatus({
      userId: "quota-target-user",
      app: "rose",
      metric: "turns",
      role: "member",
    });
    expect(checkAfterOverride.dailyLimit).toBe(500);
    expect(checkAfterOverride.dailyCount).toBe(5);

    const resetRes = await adminManageUserUsage({
      userId: "quota-target-user",
      app: "rose",
      metric: "turns",
      action: "reset",
    });
    expect(resetRes.success).toBe(true);
    expect(resetRes.dailyCount).toBe(0);

    const checkAfterReset = await getUserUsageStatus({
      userId: "quota-target-user",
      app: "rose",
      metric: "turns",
      role: "member",
    });
    expect(checkAfterReset.dailyCount).toBe(0);
  });
});
