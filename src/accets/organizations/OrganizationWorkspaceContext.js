import { createContext, useContext } from 'react';

const OrganizationWorkspaceContext = createContext(null);
export default OrganizationWorkspaceContext;

// This only selects the UI capabilities. The authenticated identity and server permissions stay unchanged.
export function useWorkspaceRole(role) {
  const workspace = useContext(OrganizationWorkspaceContext);
  return workspace && role === 'OVERLORD' ? 'SUPER_ADMIN' : role;
}

export const workspacePath = (id, path = '/streams') => `/organizations/${encodeURIComponent(id)}/workspace${path}`;

export function workspaceLocation(pathname) {
  const match = /^\/organizations\/([^/]+)\/workspace(?:\/|$)/.exec(pathname);
  if (!match) return null;
  try {
    const organizationId = decodeURIComponent(match[1]);
    if (!organizationId || organizationId.includes('/')) return null;
    return { organizationId, basename: `/organizations/${match[1]}/workspace` };
  } catch { return null; }
}
