export enum Role {
  ADMIN = 'admin',
  MANAGER = 'manager',
  MEMBER = 'member',
}

/** Roles that can see and manage every task, not only their own. */
export const ELEVATED_ROLES: readonly Role[] = [Role.ADMIN, Role.MANAGER];

export const isElevated = (role: Role) => ELEVATED_ROLES.includes(role);
