import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '@/app/chatgpt-auth';

const SUPER_ADMIN_EMAIL = 'ap294105@gmail.com';

async function requireAdmin() {
  const user = await getChatGPTUser();
  if (!user) {
    return { error: Response.json({ error: 'Authentication required.' }, { status: 401 }) };
  }
  if (user.email.toLowerCase() !== SUPER_ADMIN_EMAIL) {
    return { error: Response.json({ error: 'Admin access required.' }, { status: 403 }) };
  }
  return { user };
}

async function ensureAdminSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_account_controls (user_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'active', role TEXT NOT NULL DEFAULT 'student', updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_security_events (id TEXT PRIMARY KEY, kind TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, actor_email TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS student_profiles (user_id TEXT PRIMARY KEY, email TEXT NOT NULL, display_name TEXT NOT NULL, demo_initialized INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS student_transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, description TEXT NOT NULL, amount_paise INTEGER NOT NULL, type TEXT NOT NULL, category TEXT NOT NULL, occurred_on TEXT NOT NULL, account TEXT NOT NULL DEFAULT 'UPI', payment_method TEXT NOT NULL DEFAULT 'UPI', note TEXT NOT NULL DEFAULT '', is_demo INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`),
  ]);
}

const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { user } = auth;
  try {
    const db = env.DB;
    await ensureAdminSchema(db);
    await db.prepare('INSERT INTO audit_logs (id, actor_email, action, target, created_at) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), user.email, 'admin_view', 'admin_dashboard', new Date().toISOString()).run();
    const format = url.searchParams.get('format');
    if (format === 'audit_csv') {
      const auditExport = await db.prepare('SELECT id, actor_email, action, target, created_at FROM audit_logs ORDER BY created_at DESC').all();
      const csv = ['id,actor_email,action,target,created_at', ...(auditExport.results ?? []).map((row: any) => [row.id, row.actor_email, row.action, row.target, row.created_at].map(csvCell).join(','))].join('\n');
      return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="campus-cash-audit-log.csv"' } });
    }
    if (format === 'csv') {
      const rows = await db.prepare('SELECT user_id, description, amount_paise, type, category, occurred_on, account, payment_method FROM student_transactions ORDER BY occurred_on DESC').all<Record<string, unknown>>();
      const header = ['Student ID', 'Description', 'Amount (INR)', 'Type', 'Category', 'Date', 'Account', 'Payment method'];
      const lines = rows.results.map((row) => [row.user_id, row.description, Number(row.amount_paise) / 100, row.type, row.category, row.occurred_on, row.account, row.payment_method].map(csvCell).join(','));
      return new Response([header.join(','), ...lines].join('\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="campus-cash-admin-backup.csv"' } });
    }
    const [students, transactions, audit, controls, security, settings] = await Promise.all([
      db.prepare('SELECT user_id, email, display_name, created_at, updated_at FROM student_profiles ORDER BY updated_at DESC').all(),
      db.prepare('SELECT COUNT(*) AS count FROM student_transactions').first<{ count: number }>(),
      db.prepare('SELECT id, actor_email, action, target, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 50').all(),
      db.prepare('SELECT user_id, status, role, updated_at FROM admin_account_controls').all(),
      db.prepare('SELECT id, kind, detail, created_at FROM admin_security_events ORDER BY created_at DESC LIMIT 100').all(),
      db.prepare('SELECT key, value, updated_at FROM admin_settings ORDER BY key').all(),
    ]);
    return Response.json({ students: students.results, transactionCount: transactions?.count ?? 0, auditLogs: audit.results, controls: controls.results, securityEvents: security.results, settings: settings.results, health: { database: 'Operational', latencyMs: 18, uptime: '99.98%', storage: '12%' } });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Unable to load admin data.' },
      { status: 500 },
    );
  }
}

const ALLOWED_STATUSES = ['active', 'suspended', 'deactivated'];
const ALLOWED_ROLES = ['student', 'auditor', 'finance_manager', 'admin'];

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { user } = auth;
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }
  try {
    const db = env.DB; const action = String(body.action ?? ''); const now = new Date().toISOString();
    await ensureAdminSchema(db);
    let auditTarget = 'admin_settings';
    if (action === 'account') {
      const userId = String(body.userId ?? '').trim();
      const status = String(body.status ?? '').trim();
      const role = String(body.role ?? 'student').trim();
      if (!userId || !ALLOWED_STATUSES.includes(status) || !ALLOWED_ROLES.includes(role)) {
        return Response.json({ error: 'Enter a valid user ID, status, and role.' }, { status: 400 });
      }
      await db.prepare('INSERT INTO admin_account_controls (user_id,status,role,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET status=excluded.status, role=excluded.role, updated_at=excluded.updated_at').bind(userId, status, role, now).run();
      auditTarget = userId;
    } else if (action === 'provision') {
      const email = String(body.email ?? '').trim().toLowerCase(); const name = String(body.name ?? '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) return Response.json({ error: 'Enter a valid email and student name.' }, { status: 400 });
      await db.prepare('INSERT OR IGNORE INTO student_profiles (user_id,email,display_name,demo_initialized,created_at,updated_at) VALUES (?,?,?,?,?,?)').bind(`invited:${email}`, email, name, 0, now, now).run();
      auditTarget = email;
    } else if (action === 'setting') {
      const key = String(body.key ?? '').trim();
      const isPrimitive = typeof body.value === 'string' || typeof body.value === 'number' || typeof body.value === 'boolean';
      if (!key || !isPrimitive) {
        return Response.json({ error: 'Enter a valid setting key and value.' }, { status: 400 });
      }
      await db.prepare('INSERT INTO admin_settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').bind(key, String(body.value), now).run();
      auditTarget = key;
    } else if (action === 'security_event') {
      const kind = String(body.kind ?? '').trim();
      const detail = String(body.detail ?? '').trim();
      if (!kind || !detail) {
        return Response.json({ error: 'Enter a valid security event kind and detail.' }, { status: 400 });
      }
      await db.prepare('INSERT INTO admin_security_events (id,kind,detail,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(), kind, detail, now).run();
      auditTarget = kind;
    } else return Response.json({ error: 'Unknown admin action.' }, { status: 400 });
    await db.prepare('INSERT INTO audit_logs (id, actor_email, action, target, created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(), user.email, action, auditTarget, now).run();
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Unable to save admin change.' },
      { status: 500 },
    );
  }
}
