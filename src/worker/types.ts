export interface Env {
  DB: D1Database;
  STORAGE: R2Bucket;
  ASSETS: Fetcher;
}

export interface AuthUser {
  id: string;
  label: string;
  role: 'superadmin' | 'admin' | 'staff';
}

export interface AppVariables {
  user: AuthUser;
  sessionId: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
