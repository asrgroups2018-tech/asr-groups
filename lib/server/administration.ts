import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getTursoClient } from './turso';
import { initializeAuthSchema, initializeSchema } from './schema';
import {
  User,
  Role,
  PermissionMatrixState,
  ApprovalRule,
  AuditLogEntry,
  SystemSettingsState,
  RoleId,
  UserSession,
  CUSTOMER_ROLE_ID,
  ModuleAction,
} from '@/lib/types';
import {
  INITIAL_PERMISSION_MATRIX,
  INITIAL_SYSTEM_SETTINGS,
  MODULES_DATA,
} from '@/lib/seedData';

let dbInitialization: Promise<void> | null = null;
let authDbInitialization: Promise<void> | null = null;

async function ensureAuthDbInitialized() {
  // Production databases are provisioned before deployment. Running DDL from
  // a serverless request adds several seconds to cold login requests.
  if (process.env.NODE_ENV === 'production') return;

  if (!authDbInitialization) {
    authDbInitialization = (async () => {
      await initializeAuthSchema(getTursoClient());
    })().catch((error) => {
      authDbInitialization = null;
      throw error;
    });
  }

  const initialization = authDbInitialization;
  if (initialization) await initialization;
}

async function ensureDbInitialized() {
  // Production databases are provisioned before deployment. Keep migrations
  // available for local development without putting them on every cold start.
  if (process.env.NODE_ENV === 'production') return;

  if (!dbInitialization) {
    dbInitialization = (async () => {
      const client = getTursoClient();
      await initializeSchema(client);

      const tableInfo = await client.execute('PRAGMA table_info(users)');
      const hasCustomerId = tableInfo.rows.some((row) => String(row.name) === 'customer_id');
      if (!hasCustomerId) {
        await client.execute('ALTER TABLE users ADD COLUMN customer_id TEXT REFERENCES customers(id)');
      }

      const customerTableInfo = await client.execute('PRAGMA table_info(customers)');
      if (!customerTableInfo.rows.some((row) => String(row.name) === 'code_no')) {
        await client.execute('ALTER TABLE customers ADD COLUMN code_no TEXT');
      }

      // Audit backfills are maintenance work and must not run on the login
      // critical path. New audit entries already store their full context.
    })().catch((error) => {
      dbInitialization = null;
      throw error;
    });
  }

  await dbInitialization;
}

function parseJson<T>(value: any, fallback: T): T {
  if (!value) return fallback;
  if (typeof value === 'object') return value as T;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function mapUserRow(row: any): User {
  return {
    id: String(row.id),
    name: String(row.name),
    username: row.username ? String(row.username) : undefined,
    email: String(row.email),
    phone: String(row.phone),
    tempPassword: row.temp_password ? String(row.temp_password) : undefined,
    loginMethod: (row.login_method as 'email' | 'username') || 'username',
    avatar: row.avatar ? String(row.avatar) : undefined,
    initials: String(row.initials || 'U'),
    assignedRoleIds: parseJson<RoleId[]>(row.assigned_role_ids, [Number(row.primary_role_id || 0) as RoleId]),
    primaryRoleId: Number(row.primary_role_id || 0) as RoleId,
    status: (row.status as any) || 'Active',
    department: String(row.department || 'Administration'),
    designation: String(row.designation || 'Staff'),
    joinedDate: String(row.joined_date || '2026-01-01'),
    createdAt: String(row.created_at || '2026-01-01 09:00'),
    lastLogin: String(row.last_login || 'Never'),
    address: row.address ? String(row.address) : undefined,
    emergencyContact: row.emergency_contact ? String(row.emergency_contact) : undefined,
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    suspendReason: row.suspend_reason ? String(row.suspend_reason) : undefined,
    sessions: parseJson<UserSession[]>(row.sessions, []),
    isCustomer: Boolean(row.is_customer) || Number(row.primary_role_id) === CUSTOMER_ROLE_ID,
    customerId: row.customer_id ? String(row.customer_id) : undefined,
    partnerCompanyId: row.partner_company_id ? String(row.partner_company_id) : undefined,
  };
}

export function toPublicUser(user: User): Omit<User, 'tempPassword'> {
  const publicUser = { ...user };
  delete publicUser.tempPassword;
  return publicUser;
}

async function nextUserId(client: ReturnType<typeof getTursoClient>): Promise<string> {
  const result = await client.execute("SELECT id FROM users WHERE id LIKE 'USR-%'");
  const maxSuffix = result.rows.reduce((max, row) => {
    const match = String(row.id || '').match(/^USR-(\d+)$/i);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 1000);
  return `USR-${maxSuffix + 1}`;
}

export function mapRoleRow(row: any): Role {
  return {
    id: Number(row.id) as RoleId,
    name: String(row.name),
    code: String(row.code),
    description: String(row.description || ''),
    colorName: (row.color_name as any) || 'slate',
    bgClass: String(row.bg_class || ''),
    textClass: String(row.text_class || ''),
    borderClass: String(row.border_class || ''),
    hexColor: String(row.hex_color || '#000000'),
    isSystemProtected: Boolean(row.is_system_protected),
    userCount: Number(row.user_count || 0),
    hierarchyLevel: Number(row.hierarchy_level ?? 6),
  };
}

export function mapApprovalRuleRow(row: any): ApprovalRule {
  return {
    id: String(row.id),
    changeType: row.change_type,
    description: String(row.description || ''),
    whoCanRaise: parseJson<RoleId[]>(row.who_can_raise, []),
    whoMustApprove: Number(row.who_must_approve) as RoleId,
    amountThreshold: Number(row.amount_threshold || 0),
    autoApproveBelow: Boolean(row.auto_approve_below),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapAuditLogRow(row: any): AuditLogEntry {
  return {
    id: String(row.id),
    timestamp: String(row.timestamp),
    actorId: String(row.actor_id),
    actorName: String(row.actor_name),
    actorRoleId: Number(row.actor_role_id || 0) as RoleId,
    action: row.action,
    target: String(row.target),
    pageId: row.page_id ? String(row.page_id) : undefined,
    pageName: row.page_name ? String(row.page_name) : undefined,
    entityType: row.entity_type ? String(row.entity_type) : undefined,
    entityId: row.entity_id ? String(row.entity_id) : undefined,
    relatedUserId: row.related_user_id ? String(row.related_user_id) : undefined,
    requestId: row.request_id ? String(row.request_id) : undefined,
    beforeVal: row.before_val ? String(row.before_val) : undefined,
    afterVal: row.after_val ? String(row.after_val) : undefined,
    ipAddress: String(row.ip_address || '127.0.0.1'),
    device: String(row.device || 'Server'),
    isSensitive: Boolean(row.is_sensitive),
  };
}

// ==========================================
// Users
// ==========================================
export async function getUsers(filters?: { roleId?: number; status?: string; query?: string }): Promise<User[]> {
  await ensureDbInitialized();
  const client = getTursoClient();

  let sql = 'SELECT * FROM users WHERE 1=1';
  const args: any[] = [];
  if (filters?.status) {
    sql += ' AND status = ?';
    args.push(filters.status);
  }
  if (filters?.query) {
    sql += ' AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR phone LIKE ? OR LOWER(id) LIKE ? OR LOWER(department) LIKE ?)';
    const q = `%${filters.query.toLowerCase()}%`;
    args.push(q, q, q, q, q);
  }
  sql += ' ORDER BY created_at DESC';

  const result = await client.execute({ sql, args });
  let users = result.rows.map(mapUserRow);

  if (filters?.roleId !== undefined) {
    users = users.filter((u) => u.assignedRoleIds.includes(filters.roleId as RoleId));
  }
  return users;
}

export async function getUserById(id: string): Promise<User | null> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const result = await client.execute({
    sql: 'SELECT * FROM users WHERE id = ? COLLATE NOCASE OR LOWER(email) = LOWER(?)',
    args: [id, id],
  });
  if (result.rows.length === 0) return null;
  return mapUserRow(result.rows[0]);
}

/** Authenticate against the database-backed user credentials. */
export async function authenticateUser(identifier: string, password: string): Promise<User | null> {
  await ensureAuthDbInitialized();
  const client = getTursoClient();
  const normalizedIdentifier = identifier.trim().toLowerCase();

  if (!normalizedIdentifier || !password) return null;

  const result = await client.execute({
    sql: `SELECT * FROM users
      WHERE LOWER(email) = ? OR LOWER(COALESCE(username, '')) = ?
      LIMIT 1`,
    args: [normalizedIdentifier, normalizedIdentifier],
  });

  if (result.rows.length === 0) return null;

  const row = result.rows[0];
  const user = mapUserRow(row);
  if (user.status !== 'Active') return null;

  // ASR_ADMIN_PASSWORD is only a first-login bootstrap value for an older
  // administrator row. Once used, it is persisted to the database and the
  // database value remains the source of truth for all future logins.
  const storedPassword = row.temp_password
    ? String(row.temp_password)
    : user.assignedRoleIds.some((roleId) => roleId === 0 || roleId === 1)
      ? process.env.ASR_ADMIN_PASSWORD
      : undefined;

  if (!storedPassword || !verifyPassword(storedPassword, password)) return null;

  if (!storedPassword.startsWith('scrypt$')) {
    await client.execute({
      sql: 'UPDATE users SET temp_password = ? WHERE id = ?',
      args: [hashPasswordValue(password), user.id],
    });
  }

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  await client.execute({
    sql: 'UPDATE users SET last_login = ? WHERE id = ?',
    args: [now, user.id],
  });

  return { ...user, lastLogin: now };
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function hashPasswordValue(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

function verifyPassword(storedPassword: string, password: string): boolean {
  if (!storedPassword.startsWith('scrypt$')) return storedPassword === password;

  const [, salt, storedKey] = storedPassword.split('$');
  if (!salt || !storedKey) return false;

  const derivedKey = scryptSync(password, salt, 64);
  const expectedKey = Buffer.from(storedKey, 'hex');
  return expectedKey.length === derivedKey.length && timingSafeEqual(expectedKey, derivedKey);
}

export async function createAuthSession(
  userId: string,
  token: string,
  expiresAt: string,
): Promise<void> {
  await ensureAuthDbInitialized();
  const client = getTursoClient();
  const now = new Date().toISOString();

  await client.execute({
    sql: `INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at)
      VALUES (?, ?, ?, ?)`,
    args: [hashSessionToken(token), userId, now, expiresAt],
  });
}

export async function getUserBySessionToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  await ensureAuthDbInitialized();
  const client = getTursoClient();
  const now = new Date().toISOString();
  const result = await client.execute({
    sql: `SELECT u.* FROM auth_sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > ?
        AND u.status = 'Active'
      LIMIT 1`,
    args: [hashSessionToken(token), now],
  });

  return result.rows.length > 0 ? mapUserRow(result.rows[0]) : null;
}

export async function revokeAuthSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await ensureAuthDbInitialized();
  const client = getTursoClient();
  await client.execute({
    sql: 'UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL',
    args: [new Date().toISOString(), hashSessionToken(token)],
  });
}

export async function createUser(user: Omit<User, 'id' | 'createdAt' | 'lastLogin' | 'sessions'>): Promise<User> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const newId = await nextUserId(client);
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');

  const partnerCompanyId = user.partnerCompanyId?.trim() || undefined;
  let assignedRoleIds = user.assignedRoleIds;
  let primaryRoleId = user.primaryRoleId;
  if (partnerCompanyId) {
    const companyResult = await client.execute({ sql: 'SELECT id FROM companies WHERE id = ? AND (is_active IS NULL OR is_active != 0) LIMIT 1', args: [partnerCompanyId] });
    if (companyResult.rows.length === 0) throw new Error('Choose an active company before creating this account.');
    const partnerRole = await ensureCompanyPartnerRole(client);
    assignedRoleIds = [partnerRole.id];
    primaryRoleId = partnerRole.id;
  }
  const isAdmin = !partnerCompanyId && (assignedRoleIds.includes(0) || assignedRoleIds.includes(1));
  const isCustomer = !partnerCompanyId && assignedRoleIds.length === 1 && assignedRoleIds[0] === CUSTOMER_ROLE_ID;
  if (isCustomer) {
    if (!user.customerId) throw new Error('Select an existing customer before creating a customer login.');
    const customerResult = await client.execute({ sql: 'SELECT id, code_no FROM customers WHERE id = ? LIMIT 1', args: [user.customerId] });
    if (customerResult.rows.length === 0) throw new Error('The selected customer no longer exists. Refresh the customer list and try again.');
    const existingLogin = await client.execute({ sql: 'SELECT id FROM users WHERE customer_id = ? AND is_customer = 1 LIMIT 1', args: [user.customerId] });
    if (existingLogin.rows.length > 0) throw new Error('This customer already has a login account.');
  }
  const customerAccountId = isCustomer
    ? String((await client.execute({ sql: 'SELECT id, code_no FROM customers WHERE id = ? LIMIT 1', args: [user.customerId || ''] })).rows[0]?.code_no || user.customerId)
    : undefined;
  const newUser: User = {
    ...user,
    assignedRoleIds,
    primaryRoleId,
    id: newId,
    phone: user.phone || '',
    department: user.department || '',
    designation: user.designation || '',
    username: isAdmin || partnerCompanyId ? undefined : (customerAccountId || user.username || user.name.toLowerCase().replace(/[^a-z0-9]/g, '.')),
    loginMethod: isAdmin || partnerCompanyId ? 'email' : 'username',
    tempPassword: user.tempPassword || randomBytes(18).toString('base64url'),
    createdAt: now,
    lastLogin: 'Never',
    sessions: [],
    isCustomer,
    customerId: isCustomer ? user.customerId : undefined,
    partnerCompanyId,
  };

  const passwordToStore = newUser.tempPassword ? hashPasswordValue(newUser.tempPassword) : null;

  const insertUser = () => client.execute({
    sql: `INSERT INTO users (
      id, name, username, email, phone, temp_password, login_method, avatar, initials,
      assigned_role_ids, primary_role_id, status, department, designation, joined_date,
      created_at, last_login, address, emergency_contact, two_factor_enabled, suspend_reason,
      sessions, is_customer, customer_id, partner_company_id
    ) VALUES (?, ?, ?, ?, COALESCE(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      newUser.id,
      newUser.name,
      newUser.username || null,
      newUser.email,
      newUser.phone || '',
      passwordToStore,
      newUser.loginMethod || 'username',
      newUser.avatar || null,
      newUser.initials || 'U',
      JSON.stringify(newUser.assignedRoleIds),
      newUser.primaryRoleId,
      newUser.status,
      newUser.department,
      newUser.designation,
      newUser.joinedDate,
      newUser.createdAt,
      newUser.lastLogin,
      newUser.address || '',
      newUser.emergencyContact || '',
      newUser.twoFactorEnabled ? 1 : 0,
      newUser.suspendReason || null,
      JSON.stringify(newUser.sessions),
      newUser.isCustomer ? 1 : 0,
      newUser.customerId || null,
      newUser.partnerCompanyId || null,
    ],
  });

  for (let attempt = 0; ; attempt += 1) {
    try {
      await insertUser();
      break;
    } catch (error) {
      const isIdCollision = String(error).includes('UNIQUE constraint failed: users.id');
      if (!isIdCollision || attempt >= 4) throw error;
      newUser.id = await nextUserId(client);
    }
  }

  return newUser;
}

export async function updateUser(id: string, updates: Partial<User>): Promise<User | null> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const existing = await getUserById(id);
  if (!existing) return null;

  const updated = { ...existing, ...updates };
  const partnerCompanyId = updated.partnerCompanyId?.trim() || undefined;
  if (partnerCompanyId) {
    const companyResult = await client.execute({ sql: 'SELECT id FROM companies WHERE id = ? AND (is_active IS NULL OR is_active != 0) LIMIT 1', args: [partnerCompanyId] });
    if (companyResult.rows.length === 0) throw new Error('The selected active company is no longer available.');
    const partnerRole = await ensureCompanyPartnerRole(client);
    updated.assignedRoleIds = [partnerRole.id];
    updated.primaryRoleId = partnerRole.id;
    updated.isCustomer = false;
    updated.customerId = undefined;
  }
  const isCustomer = !partnerCompanyId && updated.assignedRoleIds.length === 1 && updated.assignedRoleIds[0] === CUSTOMER_ROLE_ID;
  if (isCustomer) {
    if (!updated.customerId) throw new Error('A customer login must remain mapped to an existing customer.');
    const customerResult = await client.execute({ sql: 'SELECT id FROM customers WHERE id = ? LIMIT 1', args: [updated.customerId] });
    if (customerResult.rows.length === 0) throw new Error('The selected customer no longer exists.');
  }
  const passwordChanged = typeof updates.tempPassword === 'string'
    && updates.tempPassword.trim().length > 0
    && updates.tempPassword !== existing.tempPassword;
  const statusChanged = updates.status !== undefined && updates.status !== existing.status;
  const accessChanged =
    updates.primaryRoleId !== undefined ||
    updates.assignedRoleIds !== undefined ||
    updates.isCustomer !== undefined ||
    updates.customerId !== undefined ||
    updates.partnerCompanyId !== undefined;
  const passwordToStore = updated.tempPassword
    ? updated.tempPassword.startsWith('scrypt$')
      ? updated.tempPassword
      : hashPasswordValue(updated.tempPassword)
    : null;

  await client.execute({
    sql: `UPDATE users SET
      name = ?, username = ?, email = ?, phone = ?, temp_password = ?, login_method = ?,
      avatar = ?, initials = ?, assigned_role_ids = ?, primary_role_id = ?, status = ?,
      department = ?, designation = ?, joined_date = ?, address = ?, emergency_contact = ?,
      two_factor_enabled = ?, suspend_reason = ?, sessions = ?, is_customer = ?, customer_id = ?, partner_company_id = ?
    WHERE id = ?`,
    args: [
      updated.name,
      updated.username || null,
      updated.email,
      updated.phone || '',
      passwordToStore,
      updated.loginMethod || 'username',
      updated.avatar || null,
      updated.initials || 'U',
      JSON.stringify(updated.assignedRoleIds),
      updated.primaryRoleId,
      updated.status,
      updated.department,
      updated.designation,
      updated.joinedDate,
      updated.address || '',
      updated.emergencyContact || '',
      updated.twoFactorEnabled ? 1 : 0,
      updated.suspendReason || null,
      JSON.stringify(updated.sessions),
      isCustomer ? 1 : 0,
      isCustomer ? updated.customerId || null : null,
      partnerCompanyId || null,
      id,
    ],
  });

  // A suspended account and an account with a changed password must not keep
  // previously issued sessions alive. Login will create a fresh session after
  // the account is active again.
  if (
    (statusChanged && (updated.status === 'Suspended' || updated.status === 'Inactive')) ||
    passwordChanged ||
    accessChanged
  ) {
    await client.execute({
      sql: 'DELETE FROM auth_sessions WHERE user_id = ?',
      args: [id],
    });
  }

  return updated;
}

async function ensureCompanyPartnerRole(client: ReturnType<typeof getTursoClient>): Promise<Role> {
  const existing = await client.execute({ sql: 'SELECT * FROM roles WHERE code = ? LIMIT 1', args: ['COMPANY_PARTNER'] });
  if (existing.rows.length) return mapRoleRow(existing.rows[0]);
  await client.execute({
    sql: `INSERT OR IGNORE INTO roles (id, name, code, description, color_name, bg_class, text_class, border_class, hex_color, is_system_protected, user_count, hierarchy_level)
          SELECT COALESCE(MAX(id) + 1, 0), ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?
          FROM roles WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = ?)`,
    args: ['Company Partner', 'COMPANY_PARTNER', 'Company-scoped account for viewing only its assigned funding and return information.', 'slate', 'bg-slate-100', 'text-slate-700', 'border-slate-300', '#475569', 7, 'COMPANY_PARTNER'],
  });
  const created = await client.execute({ sql: 'SELECT * FROM roles WHERE code = ? LIMIT 1', args: ['COMPANY_PARTNER'] });
  if (!created.rows.length) throw new Error('Unable to create the company partner access role.');
  return mapRoleRow(created.rows[0]);
}

export async function deleteUser(id: string): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [id] });
  return res.rowsAffected > 0;
}

// ==========================================
// Roles
// ==========================================
export async function getRoles(): Promise<Role[]> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute('SELECT * FROM roles ORDER BY hierarchy_level ASC');
  return res.rows.map(mapRoleRow);
}

export async function createRole(role: Omit<Role, 'id' | 'userCount'>): Promise<Role> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const maxIdRes = await client.execute('SELECT MAX(id) as max_id FROM roles');
  const nextId = (Number(maxIdRes.rows[0].max_id ?? -1) + 1) as RoleId;

  const newRole: Role = { ...role, id: nextId, userCount: 0 };
  await client.execute({
    sql: `INSERT INTO roles (
      id, name, code, description, color_name, bg_class, text_class, border_class,
      hex_color, is_system_protected, user_count, hierarchy_level
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      newRole.id, newRole.name, newRole.code, newRole.description, newRole.colorName,
      newRole.bgClass, newRole.textClass, newRole.borderClass, newRole.hexColor,
      newRole.isSystemProtected ? 1 : 0, 0, newRole.hierarchyLevel,
    ],
  });
  return newRole;
}

export async function updateRole(id: number, updates: Partial<Role>): Promise<Role | null> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const roles = await getRoles();
  const cur = roles.find((r) => r.id === id);
  if (!cur) return null;

  const updated = { ...cur, ...updates };
  await client.execute({
    sql: `UPDATE roles SET
      name = ?, code = ?, description = ?, color_name = ?, bg_class = ?, text_class = ?,
      border_class = ?, hex_color = ?, hierarchy_level = ?
    WHERE id = ?`,
    args: [
      updated.name, updated.code, updated.description, updated.colorName,
      updated.bgClass, updated.textClass, updated.borderClass, updated.hexColor,
      updated.hierarchyLevel, id,
    ],
  });
  return updated;
}

export async function deleteRole(id: number): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const roleResult = await client.execute({ sql: 'SELECT is_system_protected FROM roles WHERE id = ? LIMIT 1', args: [id] });
  if (roleResult.rows.length === 0) return false;
  if (Boolean(roleResult.rows[0].is_system_protected) || id === 0) throw new Error('System roles cannot be deleted.');
  const usersResult = await client.execute('SELECT assigned_role_ids FROM users');
  const assigned = usersResult.rows.some((row) => parseJson<number[]>(row.assigned_role_ids, []).includes(id));
  if (assigned) throw new Error('Remove this role from all assigned users before deleting it.');
  const result = await client.execute({ sql: 'DELETE FROM roles WHERE id = ?', args: [id] });
  return result.rowsAffected > 0;
}

// ==========================================
// Permission Matrix
// ==========================================
export async function getPermissionMatrix(): Promise<PermissionMatrixState> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute("SELECT data FROM permission_matrix WHERE id = 'current'");
  if (res.rows.length === 0) return normalizePermissionMatrix(INITIAL_PERMISSION_MATRIX);
  const stored = parseJson<PermissionMatrixState>(res.rows[0].data, INITIAL_PERMISSION_MATRIX);
  // Keep persisted permissions compatible when the page registry evolves.
  // Existing installations used `agents` for this page before it became Companies.
  if (!stored.companies && stored.agents) stored.companies = stored.agents;
  return normalizePermissionMatrix({ ...INITIAL_PERMISSION_MATRIX, ...stored });
}

export async function updatePermissionMatrix(matrix: PermissionMatrixState): Promise<PermissionMatrixState> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const normalized = normalizePermissionMatrix(matrix);
  await client.execute({
    sql: 'INSERT OR REPLACE INTO permission_matrix (id, data, updated_at) VALUES (?, ?, ?)',
    args: ['current', JSON.stringify(normalized), new Date().toISOString()],
  });
  return normalized;
}

function normalizePermissionMatrix(matrix: PermissionMatrixState): PermissionMatrixState {
  return Object.fromEntries(MODULES_DATA.map((module) => {
    const source = matrix[module.id] || {};
    const initial = INITIAL_PERMISSION_MATRIX[module.id] || {};
    const normalized: PermissionMatrixState[string] = JSON.parse(JSON.stringify(initial));

    // Older saves used role -> action -> boolean. Import that shape first.
    Object.entries(source).forEach(([key, value]) => {
      if (!/^\d+$/.test(key) || !value || typeof value !== 'object') return;
      // Legacy customer permissions outside the two portal defaults were
      // generated by the old role-first matrix. Only explicit current-format
      // action entries should grant those pages to a customer.
      if (
        Number(key) === CUSTOMER_ROLE_ID &&
        !['dashboard', 'loans'].includes(module.id)
      ) return;
      Object.entries(value as Record<string, unknown>).forEach(([action, allowed]) => {
        const typedAction = action as ModuleAction;
        if (module.actions.includes(typedAction) && typeof allowed === 'boolean') {
          normalized[typedAction] = {
            ...(normalized[typedAction] || {}),
            [Number(key)]: allowed,
          };
        }
      });
    });

    // Current saves use action -> role -> boolean. This wins when both
    // formats exist in a legacy record, so the latest checkbox choice wins.
    module.actions.forEach((action) => {
      const values = source[action];
      if (!values || typeof values !== 'object') return;
      normalized[action] = {
        ...(normalized[action] || {}),
        ...Object.fromEntries(
          Object.entries(values as Record<string, unknown>)
            .filter(([, allowed]) => typeof allowed === 'boolean')
            .map(([roleId, allowed]) => [Number(roleId), allowed])
        ),
      };
    });

    return [module.id, normalized];
  }));
}

// ==========================================
// Approval Rules
// ==========================================
export async function getApprovalRules(): Promise<ApprovalRule[]> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute('SELECT * FROM approval_rules ORDER BY created_at DESC');
  return res.rows.map(mapApprovalRuleRow);
}

export async function createApprovalRule(rule: Omit<ApprovalRule, 'id' | 'createdAt' | 'updatedAt'>): Promise<ApprovalRule> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const countRes = await client.execute('SELECT COUNT(*) as count FROM approval_rules');
  const nextId = `RULE-${100 + Number(countRes.rows[0].count) + 1}`;
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');

  const newRule: ApprovalRule = { ...rule, id: nextId, createdAt: now, updatedAt: now };
  await client.execute({
    sql: `INSERT INTO approval_rules (
      id, change_type, description, who_can_raise, who_must_approve, amount_threshold,
      auto_approve_below, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      newRule.id, newRule.changeType, newRule.description, JSON.stringify(newRule.whoCanRaise),
      newRule.whoMustApprove, newRule.amountThreshold, newRule.autoApproveBelow ? 1 : 0,
      newRule.isActive ? 1 : 0, newRule.createdAt, newRule.updatedAt,
    ],
  });
  return newRule;
}

export async function updateApprovalRule(id: string, updates: Partial<ApprovalRule>): Promise<ApprovalRule | null> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const rules = await getApprovalRules();
  const cur = rules.find((r) => r.id === id);
  if (!cur) return null;

  const updated = { ...cur, ...updates, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') };
  await client.execute({
    sql: `UPDATE approval_rules SET
      change_type = ?, description = ?, who_can_raise = ?, who_must_approve = ?,
      amount_threshold = ?, auto_approve_below = ?, is_active = ?, updated_at = ?
    WHERE id = ?`,
    args: [
      updated.changeType, updated.description, JSON.stringify(updated.whoCanRaise),
      updated.whoMustApprove, updated.amountThreshold, updated.autoApproveBelow ? 1 : 0,
      updated.isActive ? 1 : 0, updated.updatedAt, id,
    ],
  });
  return updated;
}

export async function deleteApprovalRule(id: string): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute({ sql: 'DELETE FROM approval_rules WHERE id = ?', args: [id] });
  return res.rowsAffected > 0;
}

// ==========================================
// Audit Logs
// ==========================================
export async function getAuditLogs(filters?: { userId?: string }): Promise<AuditLogEntry[]> {
  await ensureDbInitialized();
  const client = getTursoClient();
  if (filters?.userId) {
    const res = await client.execute({
      sql: `SELECT * FROM audit_logs
        WHERE actor_id = ? OR related_user_id = ? OR LOWER(target) LIKE LOWER(?)
        ORDER BY timestamp DESC, id DESC`,
      args: [filters.userId, filters.userId, `%(${filters.userId})%`],
    });
    return res.rows.map(mapAuditLogRow);
  }
  // Keep the shared application preload bounded; account activity uses the
  // user-specific query above so it can still show the complete history.
  const res = await client.execute('SELECT * FROM audit_logs ORDER BY timestamp DESC, id DESC LIMIT 500');
  return res.rows.map(mapAuditLogRow);
}

function extractAuditId(target: string, pattern: RegExp): string | undefined {
  const match = target.match(pattern);
  return match?.[1] || match?.[0];
}

function inferAuditPageId(action: string, target: string): string {
  const value = `${action} ${target}`.toLowerCase();
  if (value.includes('approval request') || value.includes('access request') || value.includes('request ')) return 'requests';
  if (value.includes('loan') || value.includes('installment') || value.includes('spreadsheet') || value.includes('sheet row')) return 'loans';
  if (value.includes('cheque')) return 'cheques';
  if (value.includes('customer')) return 'customers';
  if (value.includes('company') || value.includes('shareholder')) return 'companies';
  if (action === 'Login') return 'login';
  return 'admin';
}

function resolveAuditContext(entry: {
  action: string;
  target: string;
  pageId?: string;
  pageName?: string;
  entityType?: string;
  entityId?: string;
  relatedUserId?: string;
  requestId?: string;
}) {
  const pageId = entry.pageId || inferAuditPageId(entry.action, entry.target);
  const configuredPage = MODULES_DATA.find((module) => module.id === pageId);
  const pageName = entry.pageName || configuredPage?.name || (pageId === 'login' ? 'Sign in' : 'Administration');
  const requestId = entry.requestId || extractAuditId(entry.target, /\b(REQ-[A-Z0-9-]+|AR-[A-Z0-9-]+)\b/i);
  const relatedUserId = entry.relatedUserId || extractAuditId(entry.target, /\b(USR-[A-Z0-9-]+)\b/i);
  const entityId = entry.entityId || extractAuditId(
    entry.target,
    /\b(LN[A-Z0-9-]+|CUST-[A-Z0-9-]+|COMP-[A-Z0-9-]+|CHQ-[A-Z0-9-]+|INST-[A-Z0-9-]+)\b/i,
  );
  const entityType = entry.entityType || (
    entityId?.startsWith('LN') ? 'loan' :
    entityId?.startsWith('CUST-') ? 'customer' :
    entityId?.startsWith('COMP-') ? 'company' :
    entityId?.startsWith('CHQ-') ? 'cheque' :
    entityId?.startsWith('INST-') ? 'installment' :
    requestId ? 'request' : 'system'
  );

  return { pageId, pageName, entityType, entityId, relatedUserId, requestId };
}

export async function logAudit(
  entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'ipAddress' | 'device'> & {
    ipAddress?: string;
    device?: string;
  }
): Promise<AuditLogEntry> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const context = resolveAuditContext(entry);
  const now = new Date().toISOString();

  const newLog: AuditLogEntry = {
    id: `AUD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
    timestamp: now,
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRoleId: entry.actorRoleId ?? 0,
    action: entry.action,
    target: entry.target,
    ...context,
    beforeVal: entry.beforeVal,
    afterVal: entry.afterVal,
    ipAddress: entry.ipAddress || '127.0.0.1',
    device: entry.device || 'Admin Web Console',
    isSensitive: !!entry.isSensitive,
  };

  await client.execute({
    sql: `INSERT INTO audit_logs (
      id, timestamp, actor_id, actor_name, actor_role_id, action, target,
      page_id, page_name, entity_type, entity_id, related_user_id, request_id,
      before_val, after_val, ip_address, device, is_sensitive
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      newLog.id, newLog.timestamp, newLog.actorId, newLog.actorName, newLog.actorRoleId,
      newLog.action, newLog.target, newLog.pageId || null, newLog.pageName || null,
      newLog.entityType || null, newLog.entityId || null, newLog.relatedUserId || null,
      newLog.requestId || null, newLog.beforeVal || null, newLog.afterVal || null,
      newLog.ipAddress, newLog.device, newLog.isSensitive ? 1 : 0,
    ],
  });

  return newLog;
}

// ==========================================
// System Settings
// ==========================================
export async function getSystemSettings(): Promise<SystemSettingsState> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const res = await client.execute("SELECT * FROM system_settings WHERE id = 'global'");
  if (res.rows.length === 0) return INITIAL_SYSTEM_SETTINGS;

  const row = res.rows[0];
  return {
    companyProfile: parseJson(row.company_profile, INITIAL_SYSTEM_SETTINGS.companyProfile),
    shareholders: parseJson(row.shareholders, INITIAL_SYSTEM_SETTINGS.shareholders),
    securityPolicy: parseJson(row.security_policy, INITIAL_SYSTEM_SETTINGS.securityPolicy),
    featureToggles: parseJson(row.feature_toggles, INITIAL_SYSTEM_SETTINGS.featureToggles),
    lastBackupTimestamp: String(row.last_backup_timestamp || INITIAL_SYSTEM_SETTINGS.lastBackupTimestamp),
    backupStatus: (row.backup_status as any) || 'Idle',
  };
}

export async function updateSystemSettings(updates: Partial<SystemSettingsState>): Promise<SystemSettingsState> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const current = await getSystemSettings();
  const updated = {
    ...current,
    ...updates,
    companyProfile: { ...current.companyProfile, ...(updates.companyProfile || {}) },
    securityPolicy: { ...current.securityPolicy, ...(updates.securityPolicy || {}) },
    featureToggles: { ...current.featureToggles, ...(updates.featureToggles || {}) },
    shareholders: updates.shareholders || current.shareholders,
  };

  await client.execute({
    sql: `UPDATE system_settings SET
      company_profile = ?, shareholders = ?, security_policy = ?, feature_toggles = ?,
      last_backup_timestamp = ?, backup_status = ?, updated_at = ?
    WHERE id = 'global'`,
    args: [
      JSON.stringify(updated.companyProfile), JSON.stringify(updated.shareholders),
      JSON.stringify(updated.securityPolicy), JSON.stringify(updated.featureToggles),
      updated.lastBackupTimestamp, updated.backupStatus, new Date().toISOString(),
    ],
  });
  return updated;
}

export async function triggerBackup(): Promise<string> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const ts = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} IST`;
  await client.execute({
    sql: "UPDATE system_settings SET last_backup_timestamp = ?, backup_status = 'Completed' WHERE id = 'global'",
    args: [ts],
  });
  return ts;
}
