export interface Project {
  id: string;
  name: string;
  created_at: string;
  queue_count?: number;
}

export interface Queue {
  id: string;
  project_id: string;
  name: string;
  priority: number;
  concurrency_limit: number;
  is_paused: boolean;
  created_at: string;
  total_queued?: number;
  total_running?: number;
  total_completed?: number;
  total_failed?: number;
  total_dead?: number;
  avg_duration_ms?: number | null;
  retry_strategy?: 'FIXED' | 'LINEAR' | 'EXPONENTIAL';
  max_attempts?: number;
  base_delay_ms?: number;
  max_delay_ms?: number;
  jitter?: boolean;
}

export type JobStatus = 'SCHEDULED' | 'QUEUED' | 'CLAIMED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'DEAD';
export type JobType = 'IMMEDIATE' | 'DELAYED' | 'SCHEDULED' | 'RECURRING' | 'BATCH';

export interface Job {
  id: string;
  queue_id: string;
  type: JobType;
  name: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  priority: number;
  cron_expression: string | null;
  attempt_count: number;
  max_attempts: number;
  next_run_at: string;
  created_at: string;
  updated_at: string;
  executions?: JobExecution[];
  logs?: JobLog[];
}

export interface JobExecution {
  id: string;
  worker_id: string | null;
  attempt_number: number;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMED_OUT';
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  error_message: string | null;
}

export interface JobLog {
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
  message: string;
  created_at: string;
}

export interface Worker {
  id: string;
  hostname: string;
  pid: number | null;
  status: 'ONLINE' | 'IDLE' | 'DRAINING' | 'OFFLINE';
  concurrency: number;
  current_load: number;
  started_at: string;
  last_seen_at: string;
  last_heartbeat: string | null;
  cpu_pct: number | null;
  memory_mb: number | null;
}

export interface DlqEntry {
  id: string;
  job_id: string;
  job_name: string;
  queue_id: string;
  payload_snapshot: Record<string, unknown>;
  final_error: string | null;
  attempts_made: number;
  moved_at: string;
}

export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface Overview {
  queues: { active: number; paused: number };
  jobsByStatus: Partial<Record<JobStatus, number>>;
  workersByStatus: Partial<Record<Worker['status'], number>>;
}
