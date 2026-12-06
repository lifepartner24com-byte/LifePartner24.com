import { ForbiddenError, type Principal, type RoleKey, type StaffPrincipal } from "./types";

export type PermissionId =
  | "P01" | "P02" | "P03" | "P04" | "P05" | "P06" | "P07" | "P08" | "P09"
  | "P10" | "P11" | "P12" | "P13" | "P14" | "P15" | "P16" | "P17" | "P18"
  | "P19" | "P20" | "P21" | "P22" | "P23" | "P24" | "P25" | "P26" | "P27"
  | "P28" | "P29" | "P30" | "P31" | "P32" | "P33" | "P34" | "P35" | "P36"
  | "P37" | "P38" | "P39" | "P40" | "P41" | "P42" | "P43" | "P44" | "P45";

export type PermissionScope = "none" | "all";

/**
 * Two-role system (ADMIN and USER):
 * Only the single Administrator holds admin privileges.
 * P37 (creating additional staff/admins) and P45 (bulk unredacted export) are permanently denied.
 */
const ADMIN_PERMISSIONS: Record<PermissionId, PermissionScope> = {
  P01: "all", P02: "all", P03: "all", P04: "all", P05: "all",
  P06: "all", P07: "all", P08: "all", P09: "all", P10: "all",
  P11: "all", P12: "all", P13: "all", P14: "all", P15: "all",
  P16: "all", P17: "all", P18: "all", P19: "all", P20: "all",
  P21: "all", P22: "all", P23: "all", P24: "all", P25: "all",
  P26: "all", P27: "all", P28: "all", P29: "all", P30: "all",
  P31: "all", P32: "all", P33: "all", P34: "all", P35: "all",
  P36: "all", P37: "none", P38: "all", P39: "all", P40: "all",
  P41: "all", P42: "all", P43: "all", P44: "all",
  P45: "none",
};

export function resolveStaffScope(
  principal: Principal,
  permission: PermissionId,
): PermissionScope {
  if (principal.kind !== "staff") {
    return "none";
  }
  const hasAdmin = principal.roles.includes("admin" as RoleKey);
  if (!hasAdmin) {
    return "none";
  }
  return ADMIN_PERMISSIONS[permission] ?? "none";
}

export function assertStaffPermission(
  principal: Principal,
  permission: PermissionId,
  _context?: {
    assignedDeskId?: string | null;
    assignedMatchmakerId?: string | null;
    recordedBy?: string | null;
  },
): { principal: StaffPrincipal; scope: "all" } {
  if (principal.kind !== "staff") {
    throw new ForbiddenError("Administrator authentication required");
  }
  const scope = resolveStaffScope(principal, permission);
  if (scope !== "all") {
    throw new ForbiddenError(`Permission ${permission} is not permitted`);
  }
  return { principal, scope: "all" };
}
