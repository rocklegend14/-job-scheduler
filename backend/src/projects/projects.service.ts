import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query } from '../config/db';
import { notFound } from '../middleware/errorHandler';

export async function createProject(organizationId: string, userId: string, name: string) {
  const apiKey = `jsk_${crypto.randomBytes(24).toString('hex')}`;
  const apiKeyHash = await bcrypt.hash(apiKey, 10);

  const result = await query(
    `INSERT INTO projects (organization_id, name, api_key_hash, created_by)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, created_at`,
    [organizationId, name, apiKeyHash, userId],
  );

  // The plaintext API key is only ever shown once, at creation time —
  // it is never recoverable from storage afterwards, matching how most
  // token-issuing systems (Stripe, GitHub PATs) behave.
  return { ...result.rows[0], apiKey };
}

export async function listProjects(organizationId: string) {
  const result = await query(
    `SELECT p.id, p.name, p.created_at,
            (SELECT count(*) FROM queues q WHERE q.project_id = p.id) AS queue_count
     FROM projects p WHERE p.organization_id = $1 ORDER BY p.created_at DESC`,
    [organizationId],
  );
  return result.rows;
}

export async function getProject(organizationId: string, projectId: string) {
  const result = await query(
    `SELECT id, name, created_at FROM projects WHERE id = $1 AND organization_id = $2`,
    [projectId, organizationId],
  );
  if (!result.rowCount) throw notFound('Project');
  return result.rows[0];
}
