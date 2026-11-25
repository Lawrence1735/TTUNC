// The five active roles. Keep in sync with backend/app/Support/Roles.php.
export const OFFICIAL_ROLES = ['ssfgo', 'cultural_arts_head', 'director', 'scholar', 'trainee'] as const;

export type OfficialRole = (typeof OFFICIAL_ROLES)[number];

// Roles that share the admin dashboard and admin-level permissions.
export const ADMIN_LIKE_ROLES = ['ssfgo', 'cultural_arts_head'] as const;

export const isAdminLikeRole = (role: string | null | undefined): boolean =>
  (ADMIN_LIKE_ROLES as readonly string[]).includes(role ?? '');

export const getAdminLikeRoleLabel = (role: string | null | undefined): string =>
  role === 'ssfgo' ? 'SSFGO' : 'Cultural Arts Head';
