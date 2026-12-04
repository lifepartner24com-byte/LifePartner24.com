import { ForbiddenError, type Principal, type RoleKey, type StaffPrincipal } from "./types";

export type PermissionId =
  | "P01" | "P02" | "P03" | "P04" | "P05" | "P06" | "P07" | "P08" | "P09"
  | "P10" | "P11" | "P12" | "P13" | "P14" | "P15" | "P16" | "P17" | "P18"
  | "P19" | "P20" | "P21" | "P22" | "P23" | "P24" | "P25" | "P26" | "P27"
  | "P28" | "P29" | "P30" | "P31" | "P32" | "P33" | "P34" | "P35" | "P36"
  | "P37" | "P38" | "P39" | "P40" | "P41" | "P42" | "P43" | "P44" | "P45";

/**
 * Scope codes matching PRD §5:
 *  - none: denied
 *  - all: all records in scope
 *  - assigned: only cases assigned to this staff user (A)
 *  - queue: unassigned queue with masked fields (Q)
 *  - limited: restricted summary fields (L)
 *  - two_person: allowed only if actor != recorder (2P)
 */
export type PermissionScope =
  | "none"
  | "all"
  | "assigned"
  | "queue"
  | "limited"
  | "two_person";

const MATRIX: Record<PermissionId, Record<RoleKey, PermissionScope>> = {
  P01: { registration_desk: "queue", matchmaker: "none", accounts: "none", admin: "all" },
  P02: { registration_desk: "all", matchmaker: "limited", accounts: "none", admin: "all" },
  P03: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P04: { registration_desk: "assigned", matchmaker: "assigned", accounts: "limited", admin: "all" },
  P05: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  // Approved change 3: Registration Desk has NO access to P06 (full Stage 2 profile)
  P06: { registration_desk: "none", matchmaker: "assigned", accounts: "none", admin: "all" },
  // Approved change 3: Matchmaker has NO access to P07 (phone reveal)
  P07: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P08: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P09: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P10: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P11: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P12: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P13: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P14: { registration_desk: "none", matchmaker: "none", accounts: "all", admin: "all" },
  P15: { registration_desk: "none", matchmaker: "none", accounts: "two_person", admin: "two_person" },
  P16: { registration_desk: "limited", matchmaker: "none", accounts: "all", admin: "all" },
  P17: { registration_desk: "none", matchmaker: "none", accounts: "two_person", admin: "two_person" },
  P18: { registration_desk: "none", matchmaker: "none", accounts: "all", admin: "all" },
  P19: { registration_desk: "none", matchmaker: "none", accounts: "all", admin: "all" },
  P20: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P21: { registration_desk: "assigned", matchmaker: "none", accounts: "none", admin: "all" },
  P22: { registration_desk: "none", matchmaker: "assigned", accounts: "none", admin: "all" },
  P23: { registration_desk: "all", matchmaker: "all", accounts: "none", admin: "all" },
  P24: { registration_desk: "none", matchmaker: "assigned", accounts: "none", admin: "all" },
  P25: { registration_desk: "none", matchmaker: "assigned", accounts: "none", admin: "all" },
  P26: { registration_desk: "none", matchmaker: "assigned", accounts: "none", admin: "all" },
  P27: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P28: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P29: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P30: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P31: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P32: { registration_desk: "all", matchmaker: "none", accounts: "none", admin: "all" },
  P33: { registration_desk: "all", matchmaker: "none", accounts: "none", admin: "all" },
  P34: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P35: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P36: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P37: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P38: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P39: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P40: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P41: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  P42: { registration_desk: "limited", matchmaker: "none", accounts: "none", admin: "all" },
  P43: { registration_desk: "assigned", matchmaker: "assigned", accounts: "none", admin: "all" },
  P44: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "all" },
  // Hard rule P45: Bulk export of member data does not exist for ANY role.
  P45: { registration_desk: "none", matchmaker: "none", accounts: "none", admin: "none" },
};

const SCOPE_RANK: Record<PermissionScope, number> = {
  none: 0,
  limited: 1,
  queue: 2,
  assigned: 3,
  two_person: 4,
  all: 5,
};

export function resolveStaffScope(
  principal: Principal,
  permission: PermissionId,
): PermissionScope {
  if (principal.kind !== "staff" || !principal.mfa) {
    return "none";
  }
  const row = MATRIX[permission];
  let best: PermissionScope = "none";
  for (const role of principal.roles) {
    const scope = row[role] ?? "none";
    if (SCOPE_RANK[scope] > SCOPE_RANK[best]) {
      best = scope;
    }
  }
  return best;
}

export function assertStaffPermission(
  principal: Principal,
  permission: PermissionId,
  context?: {
    assignedDeskId?: string | null;
    assignedMatchmakerId?: string | null;
    recordedBy?: string | null;
  },
): { principal: StaffPrincipal; scope: Exclude<PermissionScope, "none"> } {
  if (principal.kind !== "staff" || !principal.mfa) {
    throw new ForbiddenError("Staff MFA-verified principal required");
  }
  const scope = resolveStaffScope(principal, permission);
  if (scope === "none") {
    throw new ForbiddenError(`Permission ${permission} denied for roles [${principal.roles.join(",")}]`);
  }
  if (scope === "assigned") {
    const isDeskAssigned = context?.assignedDeskId === principal.staffId;
    const isMmAssigned = context?.assignedMatchmakerId === principal.staffId;
    if (!isDeskAssigned && !isMmAssigned) {
      throw new ForbiddenError(`Case is not assigned to staff user for ${permission}`);
    }
  }
  if (scope === "two_person" && context?.recordedBy === principal.staffId) {
    throw new ForbiddenError(`Two-person rule violation on ${permission}`);
  }
  return { principal, scope };
}
