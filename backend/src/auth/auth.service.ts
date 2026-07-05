import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db';
import { AppError } from '../middleware/errorHandler';
import { signToken } from '../middleware/auth';

interface RegisterInput {
  organizationName: string;
  email: string;
  password: string;
}

export async function registerOrgAndOwner({ organizationName, email, password }: RegisterInput) {
  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rowCount) {
    throw new AppError(409, 'EMAIL_TAKEN', 'An account with that email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const slug = organizationName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').slice(0, 60);

  return withTransaction(async (client) => {
    const org = await client.query(
      `INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING id, name, slug`,
      [organizationName, `${slug}-${Date.now().toString(36)}`],
    );
    const user = await client.query(
      `INSERT INTO users (organization_id, email, password_hash, role)
       VALUES ($1, $2, $3, 'OWNER')
       RETURNING id, email, role, organization_id`,
      [org.rows[0].id, email, passwordHash],
    );
    const token = signToken({
      userId: user.rows[0].id,
      organizationId: org.rows[0].id,
      role: 'OWNER',
    });
    return { token, user: user.rows[0], organization: org.rows[0] };
  });
}

export async function login(email: string, password: string) {
  const result = await query(
    `SELECT id, email, password_hash, role, organization_id FROM users WHERE email = $1`,
    [email],
  );
  const user = result.rows[0];
  if (!user) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');

  const token = signToken({
    userId: user.id,
    organizationId: user.organization_id,
    role: user.role,
  });
  return { token, user: { id: user.id, email: user.email, role: user.role } };
}
