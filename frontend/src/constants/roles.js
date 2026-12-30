export const ROLES = {
  ADMIN: 'ADMIN',
  SALES_MANAGER: 'SALES_MANAGER',
  SALESPERSON: 'SALESPERSON',
};

export const ROLE_HOME = {
  [ROLES.ADMIN]: '/admin',
  [ROLES.SALES_MANAGER]: '/manager',
  [ROLES.SALESPERSON]: '/sales',
};

export const ROLE_LABELS = {
  [ROLES.ADMIN]: 'Admin',
  [ROLES.SALES_MANAGER]: 'Sales Manager',
  [ROLES.SALESPERSON]: 'Salesperson',
};
